/**
 * Route-level test for the Stripe webhook's cancellation-survey addition
 * (Exit Interviews, Gym Launch Secrets ch.16 — see
 * src/lib/email.ts:sendCancellationSurveyEmail and the
 * customer.subscription.deleted case in ../webhook/route.ts).
 *
 * Uses its own DB file so this file's `prisma db push` doesn't race the
 * other route-test files when Vitest runs files in parallel (same reasoning
 * as authz.test.ts / staleSession.test.ts).
 */
import { execSync } from "node:child_process";
import { existsSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@prisma/client";

const TEST_DB_PATH = path.join(
  __dirname,
  "..",
  "..",
  "..",
  "..",
  "..",
  "prisma",
  "test-integration-webhook.db"
);
const TEST_DB_URL = `file:${TEST_DB_PATH}`;

let testPrisma: PrismaClient;
let mockEvent: { type: string; data: { object: Record<string, unknown> } } | null = null;
let constructEventShouldThrow = false;
/** The customer's current subscriptions as Stripe would list them. */
let mockSubs: { status: string }[] = [];

const sendCancellationSurveyEmail = vi.fn(async () => ({ success: true, data: null }));
const sendUpgradeConfirmationEmail = vi.fn(async () => ({ success: true, data: null }));

vi.mock("@/lib/prisma", () => ({
  get prisma() {
    return testPrisma;
  },
}));
vi.mock("@/lib/stripe", () => ({
  getStripe: () => ({
    subscriptions: { list: () => ({ autoPagingToArray: async () => mockSubs }) },
    webhooks: {
      constructEvent: () => {
        if (constructEventShouldThrow) throw new Error("bad signature");
        return mockEvent;
      },
    },
  }),
}));
vi.mock("@/lib/email", () => ({
  sendCancellationSurveyEmail,
  sendUpgradeConfirmationEmail,
}));

const originalSelfHosted = process.env.SELF_HOSTED;
const originalWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
process.env.SELF_HOSTED = "false";
process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";

// Imported after the mocks/env above so the route picks up the mocked modules.
const { POST: webhookPOST } = await import("@/app/api/billing/webhook/route");

function webhookRequest() {
  return new Request("http://localhost/api/billing/webhook", {
    method: "POST",
    headers: { "stripe-signature": "t=1,v1=fake" },
    body: "{}", // constructEvent is mocked, so the raw body content doesn't matter
  });
}

function deleteTestDbFiles() {
  for (const suffix of ["", "-journal", "-wal", "-shm"]) {
    const p = TEST_DB_PATH + suffix;
    if (existsSync(p)) unlinkSync(p);
  }
}

describe(
  "POST /api/billing/webhook — customer.subscription.deleted",
  () => {
    beforeAll(() => {
      deleteTestDbFiles();
      writeFileSync(TEST_DB_PATH, "");
      execSync("npx prisma db push --skip-generate --accept-data-loss", {
        env: { ...process.env, DATABASE_URL: TEST_DB_URL },
        cwd: process.cwd(),
        stdio: "pipe",
      });
      testPrisma = new PrismaClient({ datasources: { db: { url: TEST_DB_URL } } });
    }, 60000);

    afterAll(async () => {
      await testPrisma?.$disconnect();
      deleteTestDbFiles();
      process.env.SELF_HOSTED = originalSelfHosted;
      process.env.STRIPE_WEBHOOK_SECRET = originalWebhookSecret;
    });

    beforeEach(async () => {
      mockEvent = null;
      mockSubs = [{ status: "canceled" }];
      constructEventShouldThrow = false;
      sendCancellationSurveyEmail.mockClear();
      sendUpgradeConfirmationEmail.mockClear();
      await testPrisma.user.deleteMany();
    });

    afterEach(() => {
      vi.clearAllMocks();
    });

    it("rejects an invalid signature with 400, before touching the DB", async () => {
      constructEventShouldThrow = true;
      const res = await webhookPOST(webhookRequest());
      expect(res.status).toBe(400);
      expect(sendCancellationSurveyEmail).not.toHaveBeenCalled();
    });

    it("updates status to canceled and sends the survey email for a real user", async () => {
      const user = await testPrisma.user.create({
        data: {
          email: `real-${Date.now()}@test.local`,
          passwordHash: "x",
          subscriptionStatus: "active",
        },
      });
      mockEvent = {
        type: "customer.subscription.deleted",
        data: { object: { metadata: { userId: user.id }, customer: "cus_x" } },
      };

      const res = await webhookPOST(webhookRequest());
      expect(res.status).toBe(200);

      const updated = await testPrisma.user.findUnique({ where: { id: user.id } });
      expect(updated?.subscriptionStatus).toBe("canceled");

      expect(sendCancellationSurveyEmail).toHaveBeenCalledTimes(1);
      expect(sendCancellationSurveyEmail).toHaveBeenCalledWith(user.email);
    });

    it("falls back to stripeCustomerId when no userId is in metadata", async () => {
      const user = await testPrisma.user.create({
        data: {
          email: `bycustomer-${Date.now()}@test.local`,
          passwordHash: "x",
          subscriptionStatus: "active",
          stripeCustomerId: "cus_lookup_me",
        },
      });
      mockEvent = {
        type: "customer.subscription.deleted",
        data: { object: { metadata: {}, customer: "cus_lookup_me" } },
      };

      await webhookPOST(webhookRequest());

      const updated = await testPrisma.user.findUnique({ where: { id: user.id } });
      expect(updated?.subscriptionStatus).toBe("canceled");
      expect(sendCancellationSurveyEmail).toHaveBeenCalledWith(user.email);
    });

    it("does NOT send an email for a guest account", async () => {
      const user = await testPrisma.user.create({
        data: {
          email: `guest-${Date.now()}@guest.local`,
          passwordHash: "x",
          subscriptionStatus: "active",
        },
      });
      mockEvent = {
        type: "customer.subscription.deleted",
        data: { object: { metadata: { userId: user.id }, customer: "cus_x" } },
      };

      const res = await webhookPOST(webhookRequest());
      expect(res.status).toBe(200);
      expect(sendCancellationSurveyEmail).not.toHaveBeenCalled();
    });

    it("does NOT attempt an email when no user matched the event (nothing to update)", async () => {
      mockEvent = {
        type: "customer.subscription.deleted",
        data: {
          object: { metadata: { userId: "no-such-user" }, customer: "cus_nope" },
        },
      };

      const res = await webhookPOST(webhookRequest());
      expect(res.status).toBe(200); // still acknowledged — Stripe must not retry forever
      expect(sendCancellationSurveyEmail).not.toHaveBeenCalled();
    });

    it("a cancellation-email failure does not turn the webhook response into a 500", async () => {
      const user = await testPrisma.user.create({
        data: {
          email: `flaky-${Date.now()}@test.local`,
          passwordHash: "x",
          subscriptionStatus: "active",
        },
      });
      sendCancellationSurveyEmail.mockRejectedValueOnce(new Error("resend down"));
      mockEvent = {
        type: "customer.subscription.deleted",
        data: { object: { metadata: { userId: user.id }, customer: "cus_x" } },
      };

      const res = await webhookPOST(webhookRequest());
      // The subscription-status update is what matters and already
      // succeeded — a flaky email provider must not make Stripe retry the
      // whole event (which would re-run the DB update too, harmlessly, but
      // needlessly).
      expect(res.status).toBe(200);
      const updated = await testPrisma.user.findUnique({ where: { id: user.id } });
      expect(updated?.subscriptionStatus).toBe("canceled");
    });
  },
  60000
);

describe("POST /api/billing/webhook — checkout.session.completed", () => {
  beforeAll(() => {
    // The first describe's afterAll restored these; this block needs the
    // paid (non-self-hosted) path active again.
    process.env.SELF_HOSTED = "false";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";
    deleteTestDbFiles();
    writeFileSync(TEST_DB_PATH, "");
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      env: { ...process.env, DATABASE_URL: TEST_DB_URL },
      cwd: process.cwd(),
      stdio: "pipe",
    });
    testPrisma = new PrismaClient({ datasources: { db: { url: TEST_DB_URL } } });
  }, 60000);

  afterAll(async () => {
    await testPrisma?.$disconnect();
    deleteTestDbFiles();
    process.env.SELF_HOSTED = originalSelfHosted;
    process.env.STRIPE_WEBHOOK_SECRET = originalWebhookSecret;
  });

  beforeEach(async () => {
    mockEvent = null;
    mockSubs = [{ status: "active" }];
    constructEventShouldThrow = false;
    sendCancellationSurveyEmail.mockClear();
    sendUpgradeConfirmationEmail.mockClear();
    await testPrisma.user.deleteMany();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  function completedEvent(object: Record<string, unknown>) {
    return {
      type: "checkout.session.completed",
      data: { object },
    };
  }

  it("activates the user, clears the trial clock, stores the customer, and emails them", async () => {
    const user = await testPrisma.user.create({
      data: {
        email: `upgrade-${Date.now()}@test.local`,
        passwordHash: "x",
        subscriptionStatus: "trialing",
        trialEndsAt: new Date(Date.now() + 86_400_000),
      },
    });
    mockEvent = completedEvent({
      metadata: { userId: user.id },
      customer: "cus_after_checkout",
      mode: "subscription",
    });

    const res = await webhookPOST(webhookRequest());
    expect(res.status).toBe(200);

    const updated = await testPrisma.user.findUnique({ where: { id: user.id } });
    expect(updated?.subscriptionStatus).toBe("active");
    expect(updated?.trialEndsAt).toBeNull(); // stale countdown must not survive an upgrade
    expect(updated?.stripeCustomerId).toBe("cus_after_checkout");

    expect(sendUpgradeConfirmationEmail).toHaveBeenCalledTimes(1);
    expect(sendUpgradeConfirmationEmail).toHaveBeenCalledWith(user.email);
  });

  it("falls back to the Stripe customer when no userId is in metadata", async () => {
    const user = await testPrisma.user.create({
      data: {
        email: `bycustomer-upgrade-${Date.now()}@test.local`,
        passwordHash: "x",
        subscriptionStatus: "trialing",
        stripeCustomerId: "cus_lookup_upgrade",
      },
    });
    mockEvent = completedEvent({
      metadata: {},
      customer: "cus_lookup_upgrade",
      mode: "subscription",
    });

    const res = await webhookPOST(webhookRequest());
    expect(res.status).toBe(200);

    const updated = await testPrisma.user.findUnique({ where: { id: user.id } });
    expect(updated?.subscriptionStatus).toBe("active");
    expect(updated?.trialEndsAt).toBeNull();
    expect(sendUpgradeConfirmationEmail).toHaveBeenCalledWith(user.email);
  });

  it("acknowledges a checkout that matches no user (no crash, no retry storm)", async () => {
    mockEvent = completedEvent({
      metadata: {},
      customer: "cus_no_such_customer",
      mode: "subscription",
    });

    const res = await webhookPOST(webhookRequest());
    expect(res.status).toBe(200);
    expect(sendUpgradeConfirmationEmail).not.toHaveBeenCalled();
  });

  it("activates but does NOT email a guest account", async () => {
    const user = await testPrisma.user.create({
      data: {
        email: `guest-${Date.now()}@guest.local`,
        passwordHash: "x",
        subscriptionStatus: "trialing",
      },
    });
    mockEvent = completedEvent({
      metadata: { userId: user.id },
      customer: "cus_guest",
      mode: "subscription",
    });

    const res = await webhookPOST(webhookRequest());
    expect(res.status).toBe(200);
    expect(sendUpgradeConfirmationEmail).not.toHaveBeenCalled();
    const updated = await testPrisma.user.findUnique({ where: { id: user.id } });
    expect(updated?.subscriptionStatus).toBe("active");
  });

  it("ignores non-subscription checkout sessions (e.g. one-time payment)", async () => {
    const user = await testPrisma.user.create({
      data: {
        email: `single-${Date.now()}@test.local`,
        passwordHash: "x",
        subscriptionStatus: "trialing",
      },
    });
    mockEvent = completedEvent({
      metadata: { userId: user.id },
      customer: "cus_single",
      mode: "payment",
    });

    const res = await webhookPOST(webhookRequest());
    expect(res.status).toBe(200);
    const updated = await testPrisma.user.findUnique({ where: { id: user.id } });
    expect(updated?.subscriptionStatus).toBe("trialing"); // untouched
    expect(sendUpgradeConfirmationEmail).not.toHaveBeenCalled();
  });
});

describe("POST /api/billing/webhook — reconciliation (order, replays, unpaid)", () => {
  beforeAll(() => {
    process.env.SELF_HOSTED = "false";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";
    deleteTestDbFiles();
    writeFileSync(TEST_DB_PATH, "");
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      env: { ...process.env, DATABASE_URL: TEST_DB_URL },
      cwd: process.cwd(),
      stdio: "pipe",
    });
    testPrisma = new PrismaClient({ datasources: { db: { url: TEST_DB_URL } } });
  }, 60000);

  afterAll(async () => {
    await testPrisma?.$disconnect();
    deleteTestDbFiles();
    process.env.SELF_HOSTED = originalSelfHosted;
    process.env.STRIPE_WEBHOOK_SECRET = originalWebhookSecret;
  });

  beforeEach(async () => {
    mockEvent = null;
    constructEventShouldThrow = false;
    sendCancellationSurveyEmail.mockClear();
    sendUpgradeConfirmationEmail.mockClear();
    await testPrisma.user.deleteMany();
  });

  async function payingUser(customer: string, status = "active") {
    return testPrisma.user.create({
      data: { email: `pay-${customer}@test.local`, passwordHash: "x", subscriptionStatus: status, stripeCustomerId: customer },
    });
  }

  it("a delayed 'deleted' for an old subscription does not cancel a newer paid one", async () => {
    const user = await payingUser("cus_two_subs");
    mockSubs = [{ status: "active" }, { status: "canceled" }]; // S2 active, S1 canceled
    mockEvent = {
      type: "customer.subscription.deleted",
      data: { object: { id: "sub_old", status: "canceled", metadata: { userId: user.id }, customer: "cus_two_subs" } },
    };
    expect((await webhookPOST(webhookRequest())).status).toBe(200);
    expect((await testPrisma.user.findUnique({ where: { id: user.id } }))?.subscriptionStatus).toBe("active");
    expect(sendCancellationSurveyEmail).not.toHaveBeenCalled();
  });

  it("a replayed checkout after cancellation does not restore access", async () => {
    const user = await payingUser("cus_replay", "canceled");
    mockSubs = [{ status: "canceled" }];
    mockEvent = {
      type: "checkout.session.completed",
      data: { object: { metadata: { userId: user.id }, customer: "cus_replay", mode: "subscription" } },
    };
    await webhookPOST(webhookRequest());
    expect((await testPrisma.user.findUnique({ where: { id: user.id } }))?.subscriptionStatus).toBe("canceled");
    expect(sendUpgradeConfirmationEmail).not.toHaveBeenCalled();
  });

  it("a duplicate checkout delivery sends the confirmation only once", async () => {
    const user = await payingUser("cus_dup", "trialing");
    mockSubs = [{ status: "active" }];
    mockEvent = {
      type: "checkout.session.completed",
      data: { object: { metadata: { userId: user.id }, customer: "cus_dup", mode: "subscription" } },
    };
    await webhookPOST(webhookRequest());
    await webhookPOST(webhookRequest());
    expect(sendUpgradeConfirmationEmail).toHaveBeenCalledTimes(1);
  });

  it("unpaid revokes access (Stripe has stopped retrying)", async () => {
    const user = await payingUser("cus_unpaid");
    mockSubs = [{ status: "unpaid" }];
    mockEvent = {
      type: "customer.subscription.updated",
      data: { object: { status: "unpaid", metadata: { userId: user.id }, customer: "cus_unpaid" } },
    };
    await webhookPOST(webhookRequest());
    expect((await testPrisma.user.findUnique({ where: { id: user.id } }))?.subscriptionStatus).toBe("canceled");
  });

  it("past_due keeps access during Stripe's retries", async () => {
    const user = await payingUser("cus_retrying");
    mockSubs = [{ status: "past_due" }];
    mockEvent = {
      type: "customer.subscription.updated",
      data: { object: { status: "past_due", metadata: {}, customer: "cus_retrying" } },
    };
    await webhookPOST(webhookRequest());
    expect((await testPrisma.user.findUnique({ where: { id: user.id } }))?.subscriptionStatus).toBe("past_due");
  });

  it("ignores metadata pointing at an account bound to a different customer", async () => {
    const victim = await payingUser("cus_victim");
    mockSubs = [{ status: "canceled" }];
    mockEvent = {
      type: "customer.subscription.deleted",
      data: { object: { metadata: { userId: victim.id }, customer: "cus_someone_else" } },
    };
    await webhookPOST(webhookRequest());
    expect((await testPrisma.user.findUnique({ where: { id: victim.id } }))?.subscriptionStatus).toBe("active");
  });
}, 60000);
