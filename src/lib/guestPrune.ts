import type { Prisma, PrismaClient } from "@prisma/client";

import { GUEST_EMAIL_SUFFIX } from "./guest";

/**
 * A guest is stale when it was created before `cutoff` and has had no
 * activity since: no review AND no Reading Mode visit. A guest who only
 * reads writes ReadingSession rows and never a ReviewLog, so checking
 * reviews alone would delete an active reader.
 *
 * Relative import above: scripts/prune-guests.ts runs this via `tsx`
 * outside the Next.js app, where the "@/" alias does not resolve.
 */
export function staleGuestWhere(cutoff: Date): Prisma.UserWhereInput {
  return {
    email: { endsWith: GUEST_EMAIL_SUFFIX },
    createdAt: { lt: cutoff },
    reviewLogs: { none: { reviewedAt: { gte: cutoff } } },
    readingSessions: { none: { startedAt: { gte: cutoff } } },
  };
}

/**
 * Delete stale guests and the lists/languages they created → actual count.
 *
 * Candidates are selected first, then each one is deleted in its own
 * transaction that re-checks the full stale predicate: a guest who upgraded,
 * reviewed or opened Reading after selection is skipped, never deleted.
 * The re-check deletes the User row itself under the predicate, and the
 * transaction rolls back if it no longer matches, so owned lists/languages
 * are only removed together with a still-stale guest.
 */
export async function pruneStaleGuests(prisma: PrismaClient, cutoff: Date): Promise<number> {
  const candidates = await prisma.user.findMany({
    where: staleGuestWhere(cutoff),
    select: { id: true },
  });
  let deleted = 0;
  for (const { id } of candidates) {
    try {
      await prisma.$transaction(async (tx) => {
        // Guest-created lists/languages don't cascade from User (optional
        // relation), so remove them first to avoid orphaned rows.
        await tx.wordList.deleteMany({ where: { createdById: id } });
        await tx.language.deleteMany({ where: { createdById: id } });
        const { count } = await tx.user.deleteMany({ where: { id, ...staleGuestWhere(cutoff) } });
        if (count !== 1) throw new StillActive();
      });
      deleted += 1;
    } catch (error) {
      if (!(error instanceof StillActive)) throw error;
    }
  }
  return deleted;
}

class StillActive extends Error {}
