import { NextResponse } from "next/server";
import type Stripe from "stripe";

import { logApiError } from "@/lib/apiRoute";
import { sendCancellationSurveyEmail, sendUpgradeConfirmationEmail } from "@/lib/email";
import { prisma } from "@/lib/prisma";
import { currentStatusForCustomer } from "@/lib/billing";
import { getStripe } from "@/lib/stripe";
import { isSelfHosted } from "@/lib/subscription";

const USER_FIELDS = { id: true, email: true, subscriptionStatus: true, stripeCustomerId: true } as const;

/**
 * The account a Stripe object belongs to. The stored customer binding wins;
 * metadata.userId is only trusted for an account that has no customer yet or
 * the same one, so an event can never move billing state between accounts.
 */
async function findBoundUser(customer: string | null, metadataUserId: string | undefined) {
  if (customer) {
    const bound = await prisma.user.findFirst({ where: { stripeCustomerId: customer }, select: USER_FIELDS });
    if (bound) return bound;
  }
  if (!metadataUserId) return null;
  const user = await prisma.user.findUnique({ where: { id: metadataUserId }, select: USER_FIELDS });
  if (!user) return null;
  return user.stripeCustomerId === null || user.stripeCustomerId === customer ? user : null;
}

/** Emails are best-effort: a provider failure must never make Stripe retry. */
async function bestEffortEmail(
  email: string,
  send: (to: string) => Promise<unknown>,
  label: string
) {
  if (email.endsWith("@guest.local")) return;
  try {
    await send(email);
  } catch (error) {
    logApiError(`/api/billing/webhook:${label}`, error);
  }
}

/**
 * Stripe webhook: keeps local subscription state in line with Stripe.
 * Signature-verified against the raw body; no auth session (Stripe calls
 * this server-to-server). Every event is reconciled from the customer's
 * current Stripe subscriptions, so delivery order and duplicates don't matter.
 */
export async function POST(req: Request) {
  if (isSelfHosted()) {
    return NextResponse.json({ error: "Not available" }, { status: 404 });
  }

  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const signature = req.headers.get("stripe-signature");
  if (!secret || !signature) {
    return NextResponse.json({ error: "Missing signature" }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    const rawBody = await req.text();
    event = getStripe().webhooks.constructEvent(rawBody, signature, secret);
  } catch (error) {
    logApiError("/api/billing/webhook:verify", error);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object;
        if (session.mode !== "subscription") break;
        const customer = typeof session.customer === "string" ? session.customer : null;
        const user = await findBoundUser(customer, session.metadata?.userId);
        if (!user) break; // a deleted account must not 500-loop Stripe retries
        // Bind the customer on first purchase and clear the trial clock so
        // the "X days left" UI can't render a stale countdown after payment.
        const status = customer ? await currentStatusForCustomer(customer) : "active";
        await prisma.user.update({
          where: { id: user.id },
          data: {
            subscriptionStatus: status,
            trialEndsAt: null,
            ...(customer && !user.stripeCustomerId ? { stripeCustomerId: customer } : {}),
          },
        });
        // Email only on the transition into active, so a duplicate or late
        // delivery never sends a second confirmation.
        if (user.subscriptionStatus !== "active" && status === "active") {
          await bestEffortEmail(user.email, sendUpgradeConfirmationEmail, "upgrade-email");
        }
        break;
      }

      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        const sub = event.data.object;
        const customer = typeof sub.customer === "string" ? sub.customer : null;
        if (!customer) break;
        const user = await findBoundUser(customer, sub.metadata?.userId);
        if (!user) break;
        // Reconcile from the customer's current subscriptions instead of this
        // event's snapshot: a delayed "deleted" for an old subscription must
        // not cancel a newer paid one. "Canceled at period end" still reports
        // active until the period actually ends.
        const status = await currentStatusForCustomer(customer);
        await prisma.user.update({
          where: { id: user.id },
          data: {
            subscriptionStatus: status,
            ...(user.stripeCustomerId ? {} : { stripeCustomerId: customer }),
          },
        });
        // Exit Interviews (Gym Launch Secrets, ch.16): one honest question on
        // the way out, not a retention gate. Only on the transition into
        // canceled, so replays and out-of-order events don't resend it.
        if (user.subscriptionStatus !== "canceled" && status === "canceled") {
          await bestEffortEmail(user.email, sendCancellationSurveyEmail, "cancellation-survey");
        }
        break;
      }

      default:
        // Unhandled event types are acknowledged so Stripe stops retrying.
        break;
    }
  } catch (error) {
    logApiError(`/api/billing/webhook:${event.type}`, error);
    // 500 → Stripe retries with backoff, which is what we want for a
    // transient DB failure.
    return NextResponse.json({ error: "Handler failed" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
