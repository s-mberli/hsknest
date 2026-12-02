import { NextResponse } from "next/server";

import { logApiError, requireUser } from "@/lib/apiRoute";
import { stopAllBilling } from "@/lib/billing";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rateLimit";
import { isSelfHosted } from "@/lib/subscription";

/**
 * Destructive: delete the account and everything it owns. Progress, review
 * logs, and feedback cascade from User; user-created lists and languages have
 * optional back-relations (createdById is null for seeded rows), so they must
 * be deleted explicitly or they'd be orphaned into seeded-looking rows.
 * On the hosted plan, Stripe billing is stopped first (see below).
 */
export async function DELETE() {
  const userId = await requireUser();
  if (userId instanceof NextResponse) return userId;

  // Stop billing first. Deleting the account removes the only way to reach
  // the billing portal, so a live subscription must be canceled (and open
  // Checkouts expired) before anything is deleted. If Stripe can't confirm
  // that, nothing is deleted. This runs before the one-per-day deletion
  // limit so a Stripe hiccup doesn't lock the user out until tomorrow.
  if (!isSelfHosted()) {
    const billing = await prisma.user.findUnique({
      where: { id: userId },
      select: { stripeCustomerId: true },
    });
    if (billing?.stripeCustomerId) {
      if (!rateLimit(`account-delete-billing:${userId}`, 10, 60 * 60 * 1000)) {
        return NextResponse.json({ error: "Too many attempts — try again later." }, { status: 429 });
      }
      try {
        await stopAllBilling(billing.stripeCustomerId);
      } catch (error) {
        logApiError("/api/account:stop-billing", error, userId);
        return NextResponse.json(
          {
            error:
              "We couldn't cancel your subscription, so your account was not deleted. Please try again, or cancel it in Settings → Billing first.",
            code: "BILLING_NOT_STOPPED",
          },
          { status: 502 }
        );
      }
    }
  }

  // Rate-limit destructive account deletion: 1 per user per day
  if (!rateLimit(`account-delete:${userId}`, 1, 24 * 60 * 60 * 1000)) {
    return NextResponse.json(
      { error: "Account deletion rate limited — try again tomorrow" },
      { status: 429 }
    );
  }

  try {
    await prisma.$transaction([
      // Word rows cascade from their list; other users can't be enrolled in
      // these lists (private lists are only visible to their owner).
      prisma.wordList.deleteMany({ where: { createdById: userId } }),
      prisma.language.deleteMany({ where: { createdById: userId } }),
      prisma.user.delete({ where: { id: userId } }),
    ]);

    return NextResponse.json({ ok: true });
  } catch (error) {
    logApiError("/api/account", error, userId);
    return NextResponse.json(
      { error: "Could not delete account" },
      { status: 500 }
    );
  }
}
