import { hash } from "bcryptjs";
import { randomBytes, createHash } from "crypto";
import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";

import { logApiError, parseBody, requireUser } from "@/lib/apiRoute";
import { checkoutExpiresAt, ensureCustomer } from "@/lib/billing";
import { guestSaveAllowed } from "@/lib/guestAccess";
import { commitGuestUpgrade, UpgradeConflict } from "@/lib/guestUpgrade";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rateLimit";
import { getStripe } from "@/lib/stripe";
import { isSelfHosted } from "@/lib/subscription";
import { sendVerificationEmail } from "@/lib/email";
import { guestCheckoutSchema } from "@/lib/validation";

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function POST(req: Request) {
  if (isSelfHosted()) {
    return NextResponse.json({ error: "Not available" }, { status: 404 });
  }

  const userId = await requireUser();
  if (userId instanceof NextResponse) return userId;

  if (
    !rateLimit(`billing:${userId}`, 10, 60 * 60 * 1000) ||
    !guestSaveAllowed(req)
  ) {
    return NextResponse.json({ error: "Rate limited" }, { status: 429 });
  }

  const parsed = await parseBody(req, guestCheckoutSchema);
  if (parsed instanceof NextResponse) return parsed;

  const { email, password, name, interval } = parsed;
  const normalizedEmail = email.trim().toLowerCase();
  
  if (normalizedEmail.endsWith("@guest.local")) {
    return NextResponse.json(
      { error: "Please use a real email address." },
      { status: 400 }
    );
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, stripeCustomerId: true, billingConsentAt: true },
  });
  if (!user || !user.email.endsWith("@guest.local")) {
    return NextResponse.json(
      { error: "Only guest accounts can be upgraded." },
      { status: 403 }
    );
  }

  const existing = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true },
  });
  if (existing) {
    return NextResponse.json(
      { error: "An account with this email already exists" },
      { status: 409 }
    );
  }

  const priceId =
    interval === "yearly"
      ? process.env.STRIPE_PRICE_ID_YEARLY
      : (process.env.STRIPE_PRICE_ID_MONTHLY ?? process.env.STRIPE_PRICE_ID); // fallback for existing deployments

  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  if (!priceId) {
    return NextResponse.json(
      { error: "Billing is not configured for this interval" },
      { status: 503 }
    );
  }

  try {
    const passwordHash = await hash(password, 12);
    const tokenStr = randomBytes(32).toString("hex");

    // Resolve the Stripe customer before session creation. Must happen
    // before the DB identity change so a failed session doesn't orphan the
    // user (email stays @guest.local, retries pass the guard again).
    const stripe = getStripe();

    // The customer is bound to the user only inside the upgrade transaction
    // below, so a losing concurrent request can't re-point the binding.
    // ensureCustomer creates it at most once and sets this attempt's email.
    const newCustomer = !user.stripeCustomerId;
    const customerId = await ensureCustomer(userId, user.stripeCustomerId, normalizedEmail);

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${appUrl}/dashboard?billing=success`,
      cancel_url: `${appUrl}/settings?billing=canceled`,
      metadata: { userId },
      subscription_data: { metadata: { userId } },
      expires_at: checkoutExpiresAt(),
    });

    // Only commit the identity change AFTER Stripe succeeds. On failure the
    // email stays @guest.local so the user can retry.
    try {
      await commitGuestUpgrade(prisma, {
        userId,
        guestEmail: user.email,
        email: normalizedEmail,
        passwordHash,
        tokenHash: hashToken(tokenStr),
        extra: {
          ...(name ? { name } : {}),
          ...(!user.billingConsentAt ? { billingConsentAt: new Date() } : {}),
          ...(newCustomer ? { stripeCustomerId: customerId } : {}),
        },
      });
    } catch (error) {
      // A concurrent upgrade won: this request's Checkout must not stay
      // payable, or it could start a subscription for credentials that
      // were never saved.
      if (error instanceof UpgradeConflict || (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) {
        await stripe.checkout.sessions.expire(session.id).catch((err) => {
          logApiError("/api/billing/guest-checkout:expire-loser", err, userId);
        });
      }
      throw error;
    }

    sendVerificationEmail(normalizedEmail, tokenStr).catch((err) => {
      console.error("Failed to send verification email:", err);
    });

    return NextResponse.json({ url: session.url });
  } catch (error) {
    if (error instanceof UpgradeConflict) {
      return NextResponse.json(
        { error: "This account was already saved. Sign in with the email you chose." },
        { status: 409 }
      );
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json({ error: "Email already in use" }, { status: 409 });
    }
    logApiError("/api/billing/guest-checkout", error, userId);
    return NextResponse.json(
      { error: "Could not start checkout" },
      { status: 500 }
    );
  }
}
