import { hash } from "bcryptjs";
import { randomBytes, createHash } from "crypto";
import { NextResponse } from "next/server";

import { logApiError, parseBody, requireUser } from "@/lib/apiRoute";
import { guestSaveAllowed } from "@/lib/guestAccess";
import { commitGuestUpgrade, UpgradeConflict } from "@/lib/guestUpgrade";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rateLimit";
import { sendVerificationEmail } from "@/lib/email";
import { signupSchema } from "@/lib/validation";

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/**
 * Upgrade a guest account to a real one: set a chosen email + password on the
 * existing User row so every word, list, and review survives. Guest-only —
 * regular accounts change credentials elsewhere (future account settings).
 */
export async function POST(req: Request) {
  const userId = await requireUser();
  if (userId instanceof NextResponse) return userId;

  if (
    !rateLimit(`upgrade:${userId}`, 5, 60 * 60 * 1000) ||
    !guestSaveAllowed(req)
  ) {
    return NextResponse.json(
      { error: "Too many attempts — please try again later." },
      { status: 429 }
    );
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true },
  });
  if (!user?.email.endsWith("@guest.local")) {
    return NextResponse.json(
      { error: "Only guest accounts can be upgraded." },
      { status: 403 }
    );
  }

  const parsed = await parseBody(req, signupSchema);
  if (parsed instanceof NextResponse) return parsed;

  const { email, password, name } = parsed;
  const normalizedEmail = email.toLowerCase();
  if (normalizedEmail.endsWith("@guest.local")) {
    return NextResponse.json(
      { error: "Please use a real email address." },
      { status: 400 }
    );
  }

  const existing = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true },
  });
  if (existing) {
    return NextResponse.json(
      { error: "This email already has an account. To keep this guest progress, save it with a different email — signing in to your existing account won't bring it over." },
      { status: 409 }
    );
  }

  const passwordHash = await hash(password, 12);
  try {
    const token = randomBytes(32).toString("hex");
    await commitGuestUpgrade(prisma, {
      userId,
      guestEmail: user.email,
      email: normalizedEmail,
      passwordHash,
      tokenHash: hashToken(token),
      extra: { name: name ?? null },
    });

    // Fire-and-forget verification email — mirrors signup so upgraded users get
    // the same (soft, non-blocking) verify link instead of a dead-end banner.
    sendVerificationEmail(normalizedEmail, token).catch((err) => {
      console.error("Failed to send verification email:", err);
    });

    return NextResponse.json({ email: normalizedEmail });
  } catch (error) {
    if (error instanceof UpgradeConflict) {
      return NextResponse.json(
        { error: "This account was already saved. Sign in with the email you chose." },
        { status: 409 }
      );
    }
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code?: string }).code === "P2002"
    ) {
      return NextResponse.json(
        { error: "This email already has an account. To keep this guest progress, save it with a different email — signing in to your existing account won't bring it over." },
        { status: 409 }
      );
    }
    logApiError("/api/account/upgrade", error, userId);
    return NextResponse.json(
      { error: "Could not upgrade account" },
      { status: 500 }
    );
  }
}
