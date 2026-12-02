import { NextResponse } from "next/server";

import { logApiError, parseBody, requireUser } from "@/lib/apiRoute";
import {
  checkoutExpiresAt,
  checkoutIdempotencyKey,
  customerSubscriptions,
  ensureCustomer,
  hasLiveSubscription,
} from "@/lib/billing";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rateLimit";
import { getStripe } from "@/lib/stripe";
import { isSelfHosted } from "@/lib/subscription";
import { checkoutIntervalSchema } from "@/lib/validation";

/**
 * Start a Stripe Checkout session for the hosted plan. The client sends
 * the user here after they tick the EU withdrawal-right acknowledgment;
 * we stamp billingConsentAt before redirecting.
 */
export async function POST(req: Request) {
  if (isSelfHosted()) {
    return NextResponse.json({ error: "Not available" }, { status: 404 });
  }

  const userId = await requireUser();
  if (userId instanceof NextResponse) return userId;

  if (!rateLimit(`billing:${userId}`, 10, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "Rate limited" }, { status: 429 });
  }

  const body = await parseBody(req, checkoutIntervalSchema);
  if (body instanceof NextResponse) return body;
  const interval = body.interval === "yearly" ? "yearly" : "monthly";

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
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, stripeCustomerId: true, billingConsentAt: true },
    });
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // A guest has throwaway @guest.local credentials and no way to log back
    // in. Paying now would orphan the subscription on an unreachable account,
    // so require a real account (email + password) first — same userId, so
    // all their progress carries straight over.
    if (user.email.endsWith("@guest.local")) {
      return NextResponse.json(
        {
          error: "Create your account before subscribing.",
          code: "GUEST_MUST_UPGRADE",
        },
        { status: 400 }
      );
    }

    const stripe = getStripe();

    // Reuse the Stripe customer across checkout attempts (created at most
    // once, see ensureCustomer).
    const customerId = await ensureCustomer(userId, user.stripeCustomerId, user.email);
    if (!user.stripeCustomerId) {
      await prisma.user.update({
        where: { id: userId },
        data: { stripeCustomerId: customerId },
      });
    }

    // One subscription per account: a second Checkout would bill twice.
    // Existing subscribers manage their plan in the billing portal. (A brand
    // new customer has no subscriptions, so the lookup is skipped.)
    if (user.stripeCustomerId && hasLiveSubscription(await customerSubscriptions(customerId))) {
      return NextResponse.json(
        {
          error: "You already have a subscription. Manage it in Settings → Billing.",
          code: "ALREADY_SUBSCRIBED",
        },
        { status: 409 }
      );
    }

    // The Upgrade button's consent checkbox is required client-side; the
    // timestamp is the durable record (EU withdrawal-right acknowledgment).
    // Only stamp the FIRST consent — subsequent checkout attempts must not
    // overwrite the original timestamp so a compliance record stays intact.
    if (!user.billingConsentAt) {
      await prisma.user.update({
        where: { id: userId },
        data: { billingConsentAt: new Date() },
      });
    }

    // Concurrent clicks/tabs get the same session (idempotency key), and an
    // abandoned session stops being payable after ~30 minutes instead of 24h,
    // so old URLs can't add a second subscription later.
    const now = Date.now();
    const session = await stripe.checkout.sessions.create(
      {
        mode: "subscription",
        customer: customerId,
        line_items: [{ price: priceId, quantity: 1 }],
        success_url: `${appUrl}/dashboard?billing=success`,
        cancel_url: `${appUrl}/settings?billing=canceled`,
        metadata: { userId },
        subscription_data: { metadata: { userId } },
        expires_at: checkoutExpiresAt(now),
      },
      { idempotencyKey: checkoutIdempotencyKey(userId, interval, now) }
    );

    return NextResponse.json({ url: session.url });
  } catch (error) {
    logApiError("/api/billing/checkout", error, userId);
    return NextResponse.json(
      { error: "Could not start checkout" },
      { status: 500 }
    );
  }
}
