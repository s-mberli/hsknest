import { prisma } from "@/lib/prisma";
import { getSubscriptionInfo } from "@/lib/subscription";

/**
 * Reading stays free after the trial, including "add to deck" (decision
 * 2026-12-03, audit #12). What a learner can't do without a plan is *study*
 * the words they collect. For those learners, deck adds report how many
 * words are waiting, so Reading can name the gap honestly instead of
 * locking the button. Null for anyone who can study (and self-hosted).
 */
export async function studyGap(userId: string): Promise<{ waiting: number } | null> {
  const sub = await getSubscriptionInfo(userId);
  if (sub.access) return null;
  const waiting = await prisma.userProgress.count({ where: { userId, state: "NEW" } });
  return { waiting };
}
