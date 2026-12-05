import { beforeEach, describe, expect, it, vi } from "vitest";

const cancel = vi.fn(async (id: string) => ({ id }));
const expire = vi.fn(async (id: string) => ({ id }));
let subs: { id: string; status: string }[] = [];
let openSessions: { id: string }[] = [];
const customersCreate = vi.fn<(params: unknown, opts?: unknown) => Promise<{ id: string }>>(async () => ({ id: "cus_new" }));
const customersUpdate = vi.fn<(id: string, params: unknown) => Promise<object>>(async () => ({}));

vi.mock("@/lib/stripe", () => ({
  getStripe: () => ({
    subscriptions: {
      list: () => ({ autoPagingToArray: async () => subs }),
      cancel,
    },
    customers: { create: customersCreate, update: customersUpdate },
    checkout: { sessions: { list: async () => ({ data: openSessions }), expire } },
  }),
}));

import {
  checkoutExpiresAt,
  checkoutIdempotencyKey,
  ensureCustomer,
  hasLiveSubscription,
  localStatusFromStripe,
  stopAllBilling,
} from "@/lib/billing";

beforeEach(() => {
  customersCreate.mockClear();
  customersUpdate.mockClear();
  cancel.mockClear();
  expire.mockClear();
  subs = [];
  openSessions = [];
});

describe("localStatusFromStripe", () => {
  it("grants access for active/trialing, keeps it for past_due, revokes for unpaid", () => {
    expect(localStatusFromStripe(["active"])).toBe("active");
    expect(localStatusFromStripe(["trialing"])).toBe("active");
    expect(localStatusFromStripe(["past_due"])).toBe("past_due");
    expect(localStatusFromStripe(["unpaid"])).toBe("canceled");
    expect(localStatusFromStripe([])).toBe("canceled");
  });

  it("any active subscription wins over old canceled ones (order-independent)", () => {
    expect(localStatusFromStripe(["canceled", "active"])).toBe("active");
    expect(localStatusFromStripe(["active", "canceled"])).toBe("active");
  });
});

describe("hasLiveSubscription", () => {
  it("blocks a new Checkout for active, trialing, past_due and unpaid", () => {
    for (const status of ["active", "trialing", "past_due", "unpaid"]) {
      expect(hasLiveSubscription([{ status } as never])).toBe(true);
    }
    expect(hasLiveSubscription([{ status: "canceled" } as never, { status: "incomplete_expired" } as never])).toBe(false);
    // An abandoned first payment must not lock the user out of retrying.
    expect(hasLiveSubscription([{ status: "incomplete" } as never])).toBe(false);
  });
});

describe("stopAllBilling", () => {
  it("cancels every live subscription and expires open checkouts", async () => {
    subs = [
      { id: "sub_a", status: "active" },
      { id: "sub_b", status: "past_due" },
      { id: "sub_c", status: "canceled" },
      { id: "sub_d", status: "incomplete" },
    ];
    openSessions = [{ id: "cs_1" }];
    expect(await stopAllBilling("cus_x")).toEqual({ canceled: 3, expired: 1 });
    expect(cancel.mock.calls.map(([id]) => id)).toEqual(["sub_a", "sub_b", "sub_d"]);
    expect(expire).toHaveBeenCalledWith("cs_1");
  });

  it("propagates a Stripe failure so deletion can refuse", async () => {
    subs = [{ id: "sub_a", status: "active" }];
    cancel.mockRejectedValueOnce(new Error("stripe down"));
    await expect(stopAllBilling("cus_x")).rejects.toThrow("stripe down");
  });
});

describe("checkout guards", () => {
  it("gives concurrent requests in the same window the same idempotency key", () => {
    const t = Date.UTC(2026, 11, 2, 10, 0, 5);
    expect(checkoutIdempotencyKey("u1", "monthly", t)).toBe(checkoutIdempotencyKey("u1", "monthly", t + 30_000));
    expect(checkoutIdempotencyKey("u1", "monthly", t)).not.toBe(checkoutIdempotencyKey("u1", "yearly", t));
  });

  it("expires sessions after Stripe's 30-minute minimum, identically within a window", () => {
    const t = Date.UTC(2026, 11, 2, 10, 0, 5);
    for (const now of [t, t + 1_000, t + 9 * 60_000]) {
      expect(checkoutExpiresAt(now) - now / 1000).toBeGreaterThanOrEqual(30 * 60);
      expect(checkoutExpiresAt(now) - now / 1000).toBeLessThanOrEqual(42 * 60);
    }
    // Same idempotency key ⇒ same parameters, or Stripe rejects the retry.
    expect(checkoutIdempotencyKey("u1", "monthly", t)).toBe(checkoutIdempotencyKey("u1", "monthly", t + 1_000));
    expect(checkoutExpiresAt(t)).toBe(checkoutExpiresAt(t + 1_000));
  });
});

describe("ensureCustomer", () => {
  it("creates at most once with key-stable params, then sets the email separately", async () => {
    expect(await ensureCustomer("u1", null, "a@example.com")).toBe("cus_new");
    await ensureCustomer("u1", null, "b@example.com"); // retry with another email
    expect(customersCreate.mock.calls.map(([params]) => params)).toEqual([
      { metadata: { userId: "u1" } },
      { metadata: { userId: "u1" } },
    ]);
    expect(customersCreate.mock.calls[0][1]).toEqual({ idempotencyKey: "customer:u1" });
    expect(customersUpdate).toHaveBeenLastCalledWith("cus_new", { email: "b@example.com" });
  });

  it("reuses an existing customer without creating one", async () => {
    expect(await ensureCustomer("u1", "cus_old", "a@example.com")).toBe("cus_old");
    expect(customersCreate).not.toHaveBeenCalled();
    expect(customersUpdate).toHaveBeenCalledWith("cus_old", { email: "a@example.com" });
  });
});
