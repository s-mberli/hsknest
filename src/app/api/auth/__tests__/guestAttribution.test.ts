/**
 * Guest start stores the visitor's first-touch campaign labels on the new
 * User row, and drops anything that is not a short campaign label.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/registration", () => ({ isGuestModeEnabled: () => true }));
vi.mock("@/lib/session", () => ({ getCurrentUserId: vi.fn(async () => null) }));
vi.mock("@/lib/rateLimit", () => ({ rateLimit: vi.fn(() => true) }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: "existing-guest-id" }), set: vi.fn() }),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: { user: { create: vi.fn(async () => ({ id: "u1" })) } },
}));

import { prisma } from "@/lib/prisma";
import { POST } from "@/app/api/auth/guest/route";
import { signupSchema } from "@/lib/validation";

function guest(body?: unknown) {
  return new Request("http://localhost/api/auth/guest", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const created = () =>
  (vi.mocked(prisma.user.create).mock.calls.at(-1)?.[0] as { data: Record<string, unknown> }).data;

beforeEach(() => vi.mocked(prisma.user.create).mockClear());

describe("guest start attribution", () => {
  it("stores the first-touch source and campaign", async () => {
    const res = await POST(guest({ source: "newsletter", campaign: "spring2" }));
    expect(res.status).toBe(201);
    expect(created()).toMatchObject({ acquisitionSource: "newsletter", acquisitionCampaign: "spring2" });
  });

  it("creates an unattributed guest when the body is missing or malformed", async () => {
    expect((await POST(guest())).status).toBe(201);
    expect(created()).toMatchObject({ acquisitionSource: null, acquisitionCampaign: null });
    expect((await POST(guest({ source: "<script>", campaign: 7 }))).status).toBe(201);
    expect(created()).toMatchObject({ acquisitionSource: null, acquisitionCampaign: null });
  });
});

describe("signup schema attribution", () => {
  it("drops malformed attribution instead of rejecting the signup", () => {
    const parsed = signupSchema.safeParse({
      email: "a@example.com",
      password: "long-enough-pw",
      source: 42,
      campaign: "x".repeat(500),
    });
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.source).toBeUndefined();
    expect(parsed.success && parsed.data.campaign).toBeUndefined();
  });
});
