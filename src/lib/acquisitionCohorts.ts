/**
 * Acquisition cohort maths for the video pilot (and any tagged campaign).
 *
 * Definitions (agreed before the pilot, so results can't move the goalposts):
 * - first study: a learner's earliest ReviewLog.reviewedAt;
 * - returned: at least one review on a later UTC calendar day, no more than
 *   7 × 24 h after the first study;
 * - mature: the 7-day window has fully elapsed at report time. Immature
 *   learners are counted for first study but left out of the return rate.
 *
 * Kept free of Prisma so it is unit-testable; the script feeds it rows.
 */

export const RETURN_WINDOW_MS = 7 * 86_400_000;

export interface LearnerRow {
  source: string | null;
  campaign: string | null;
  isGuest: boolean;
  /** Review timestamps; only the earliest few days matter. */
  reviews: Date[];
}

export interface CohortSummary {
  key: string;
  accounts: number;
  guests: number;
  firstStudy: number;
  mature: number;
  returned: number;
  /** returned / mature, or null when no learner is mature yet. */
  returnRate: number | null;
}

function utcDay(d: Date): number {
  return Math.floor(d.getTime() / 86_400_000);
}

/** Did this learner study on a later UTC day within the window? */
export function learnerOutcome(
  reviews: Date[],
  now: Date
): { studied: boolean; mature: boolean; returned: boolean } {
  if (reviews.length === 0) return { studied: false, mature: false, returned: false };
  const first = reviews.reduce((a, b) => (b < a ? b : a));
  const end = first.getTime() + RETURN_WINDOW_MS;
  const returned = reviews.some(
    (r) => utcDay(r) > utcDay(first) && r.getTime() <= end
  );
  // A learner who already returned is settled even before the window closes.
  const mature = returned || now.getTime() >= end;
  return { studied: true, mature, returned };
}

export function cohortKey(row: Pick<LearnerRow, "source" | "campaign">): string {
  if (!row.source) return "(unattributed)";
  return row.campaign ? `${row.source}/${row.campaign}` : row.source;
}

export function summarizeCohorts(rows: LearnerRow[], now: Date): CohortSummary[] {
  const byKey = new Map<string, CohortSummary>();
  for (const row of rows) {
    const key = cohortKey(row);
    const s =
      byKey.get(key) ??
      { key, accounts: 0, guests: 0, firstStudy: 0, mature: 0, returned: 0, returnRate: null };
    s.accounts += 1;
    if (row.isGuest) s.guests += 1;
    const o = learnerOutcome(row.reviews, now);
    if (o.studied) s.firstStudy += 1;
    if (o.mature) s.mature += 1;
    if (o.returned) s.returned += 1;
    byKey.set(key, s);
  }
  const out = [...byKey.values()];
  for (const s of out) s.returnRate = s.mature > 0 ? s.returned / s.mature : null;
  return out.sort((a, b) => b.firstStudy - a.firstStudy || a.key.localeCompare(b.key));
}

/** Fixed-width table; aggregate counts only, never identities. */
export function formatCohortTable(rows: CohortSummary[]): string {
  const header = ["cohort", "accounts", "guests", "first study", "mature", "returned ≤7d", "return rate"];
  const body = rows.map((r) => [
    r.key,
    String(r.accounts),
    String(r.guests),
    String(r.firstStudy),
    String(r.mature),
    String(r.returned),
    r.returnRate === null ? "–" : `${Math.round(r.returnRate * 100)}%`,
  ]);
  const all = [header, ...body];
  const widths = header.map((_, i) => Math.max(...all.map((r) => r[i].length)));
  return all.map((r) => r.map((c, i) => c.padEnd(widths[i])).join("  ")).join("\n");
}

/**
 * Reading after the trial (decision 2026-12-03, review in January): do
 * learners whose trial has ended come back to Reading? Aggregate only.
 */
export interface ExpiredReader {
  trialEndedAt: Date;
  readingStarts: Date[];
}

export interface ReadingAfterTrial {
  expired: number;
  returnedToReading: number;
  /** Distinct UTC days with Reading after the trial ended, summed over learners. */
  readingDays: number;
}

export function summarizeReadingAfterTrial(rows: ExpiredReader[]): ReadingAfterTrial {
  let returnedToReading = 0;
  let readingDays = 0;
  for (const r of rows) {
    const days = new Set(
      r.readingStarts.filter((d) => d > r.trialEndedAt).map((d) => utcDay(d))
    );
    if (days.size > 0) returnedToReading += 1;
    readingDays += days.size;
  }
  return { expired: rows.length, returnedToReading, readingDays };
}
