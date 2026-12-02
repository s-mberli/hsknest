import type Stripe from "stripe";

import { getStripe } from "@/lib/stripe";

/**
 * Stripe → local billing state, derived from the customer's *current*
 * subscriptions rather than from whichever webhook arrived last. Stripe does
 * not guarantee event order and may deliver an event more than once, so a
 * delayed "deleted" for an old subscription must not cancel a newer paid one,
 * and a replayed checkout must not resurrect a canceled one.
 */

export type LocalStatus = "active" | "past_due" | "canceled";

/**
 * Subscriptions that still bill, or may still bill, the customer. A new
 * Checkout is refused while one exists, and account deletion cancels them.
 * `incomplete` is included for deletion: its first invoice can still be paid.
 */
export const LIVE_SUBSCRIPTION_STATUSES: readonly Stripe.Subscription.Status[] = [
  "active",
  "trialing",
  "past_due",
  "unpaid",
  "incomplete",
];

/**
 * Local status for a set of Stripe subscription statuses (pure).
 * - active/trialing → access;
 * - past_due → access during Stripe's retry period;
 * - unpaid → no access: Stripe has stopped retrying, and its guidance is to
 *   revoke access (previously mapped to past_due, which kept access forever).
 */
export function localStatusFromStripe(statuses: readonly string[]): LocalStatus {
  if (statuses.some((s) => s === "active" || s === "trialing")) return "active";
  if (statuses.some((s) => s === "past_due")) return "past_due";
  return "canceled";
}

/** Every subscription of a customer (any status), newest first. */
export async function customerSubscriptions(customerId: string): Promise<Stripe.Subscription[]> {
  // Auto-paginate: a live subscription must never hide behind old ones.
  return getStripe()
    .subscriptions.list({ customer: customerId, status: "all", limit: 100 })
    .autoPagingToArray({ limit: 1000 });
}

/** The customer's local status right now, from Stripe's current state. */
export async function currentStatusForCustomer(customerId: string): Promise<LocalStatus> {
  const subs = await customerSubscriptions(customerId);
  return localStatusFromStripe(subs.map((s) => s.status));
}

export function hasLiveSubscription(subs: readonly Stripe.Subscription[]): boolean {
  return subs.some((s) => s.status !== "incomplete" && LIVE_SUBSCRIPTION_STATUSES.includes(s.status));
}

/**
 * Stop all billing for a customer: cancel every live subscription and
 * expire open Checkout Sessions. Throws on any Stripe failure, so callers
 * (account deletion) can refuse to proceed while billing may still run.
 */
export async function stopAllBilling(customerId: string): Promise<{ canceled: number; expired: number }> {
  const stripe = getStripe();
  let canceled = 0;
  for (const sub of await customerSubscriptions(customerId)) {
    if (!LIVE_SUBSCRIPTION_STATUSES.includes(sub.status)) continue;
    await stripe.subscriptions.cancel(sub.id);
    canceled += 1;
  }
  let expired = 0;
  const open = await stripe.checkout.sessions.list({ customer: customerId, status: "open", limit: 100 });
  for (const session of open.data) {
    await stripe.checkout.sessions.expire(session.id);
    expired += 1;
  }
  return { canceled, expired };
}

const CHECKOUT_WINDOW_MS = 600_000; // 10 minutes

/**
 * Idempotency key for creating a Checkout Session: concurrent clicks or tabs
 * within the same 10-minute window get the *same* session instead of two
 * payable ones. Different intervals are different purchases.
 */
export function checkoutIdempotencyKey(userId: string, interval: string, now = Date.now()): string {
  return `checkout:${userId}:${interval}:${Math.floor(now / CHECKOUT_WINDOW_MS)}`;
}

/**
 * Checkout Session expiry, ~31–41 minutes out (Stripe's minimum is 30).
 * Derived from the same 10-minute window as the idempotency key, never from
 * the exact second: Stripe rejects a reused key whose parameters differ, so
 * a second click a moment later must send an identical expires_at.
 */
export function checkoutExpiresAt(now = Date.now()): number {
  const windowEnd = (Math.floor(now / CHECKOUT_WINDOW_MS) + 1) * CHECKOUT_WINDOW_MS;
  return Math.floor(windowEnd / 1000) + 31 * 60;
}

/**
 * The user's Stripe customer, created at most once. The idempotent create
 * carries only the userId (identical on every retry); the email is set by a
 * separate update, so a retry with a different email can't hit Stripe's
 * "same key, different parameters" error for 24 hours.
 */
export async function ensureCustomer(userId: string, existing: string | null, email: string): Promise<string> {
  const stripe = getStripe();
  const id =
    existing ??
    (await stripe.customers.create({ metadata: { userId } }, { idempotencyKey: `customer:${userId}` })).id;
  await stripe.customers.update(id, { email });
  return id;
}
