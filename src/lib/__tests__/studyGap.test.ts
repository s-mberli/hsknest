import { beforeEach, describe, expect, it, vi } from "vitest";

const { access, count } = vi.hoisted(() => ({
  access: { value: true },
  count: vi.fn<(args: unknown) => Promise<number>>(async () => 12),
}));
vi.mock("@/lib/subscription", () => ({
  getSubscriptionInfo: async () => ({ access: access.value }),
}));
vi.mock("@/lib/prisma", () => ({ prisma: { userProgress: { count } } }));

import { studyGap } from "@/lib/reading/studyGap";
import { studyGapMessage } from "@/lib/reading/studyGapMessage";

beforeEach(() => count.mockClear());

describe("Reading study gap (audit #12 decision: Reading stays free)", () => {
  it("is silent for learners who can study", async () => {
    access.value = true;
    expect(await studyGap("u1")).toBeNull();
    expect(count).not.toHaveBeenCalled();
  });

  it("reports the words waiting for a learner whose trial ended", async () => {
    access.value = false;
    expect(await studyGap("u1")).toEqual({ waiting: 12 });
    expect(count).toHaveBeenCalledWith({ where: { userId: "u1", state: "NEW" } });
  });

  it("names the gap in one honest line", () => {
    expect(studyGapMessage("你 added", 12)).toBe(
      "你 added · 12 words waiting — subscribe to study them with spaced repetition"
    );
    expect(studyGapMessage("你 added", 1)).toContain("1 word waiting");
  });
});
