/**
 * Read-only acquisition cohort report (aggregate counts, no identities).
 *
 *   npx tsx scripts/acquisition-cohorts.ts --since 2026-12-01 [--until 2027-01-05]
 *
 * Groups accounts created in [since, until) by first-touch source/campaign
 * (User.acquisitionSource / acquisitionCampaign) and reports, per cohort:
 * first study, learners whose 7-day window has elapsed, and how many of
 * those studied again on a later UTC day within 7 days. Definitions live in
 * src/lib/acquisitionCohorts.ts.
 *
 * Also reports whether learners whose trial has ended come back to Reading
 * (which stays free after the trial).
 *
 * Excludes ADMIN_EMAIL and any address in COHORT_EXCLUDE_EMAILS (comma
 * separated) so owner/test activity stays out. Never writes to the database.
 */
import {
  formatCohortTable,
  RETURN_WINDOW_MS,
  summarizeCohorts,
  summarizeReadingAfterTrial,
  type LearnerRow,
} from "../src/lib/acquisitionCohorts";
import { prisma } from "../src/lib/prisma";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function parseDay(value: string | undefined, fallback: Date): Date {
  if (!value) return fallback;
  const d = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) {
    console.error(`Invalid date: ${value} (expected YYYY-MM-DD)`);
    process.exit(1);
  }
  return d;
}

async function main() {
  const now = new Date();
  const since = parseDay(arg("since"), new Date(now.getTime() - 28 * 86_400_000));
  const until = parseDay(arg("until"), now);

  const excluded = new Set(
    [process.env.ADMIN_EMAIL ?? "", ...(process.env.COHORT_EXCLUDE_EMAILS ?? "").split(",")]
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean)
  );

  const users = await prisma.user.findMany({
    where: { createdAt: { gte: since, lt: until } },
    select: { id: true, email: true, acquisitionSource: true, acquisitionCampaign: true },
  });

  const rows: LearnerRow[] = [];
  for (const u of users) {
    if (excluded.has(u.email.toLowerCase())) continue;
    const first = await prisma.reviewLog.findFirst({
      where: { userId: u.id },
      orderBy: { reviewedAt: "asc" },
      select: { reviewedAt: true },
    });
    const reviews = first
      ? (
          await prisma.reviewLog.findMany({
            where: {
              userId: u.id,
              reviewedAt: {
                gte: first.reviewedAt,
                lte: new Date(first.reviewedAt.getTime() + RETURN_WINDOW_MS),
              },
            },
            select: { reviewedAt: true },
          })
        ).map((r) => r.reviewedAt)
      : [];
    rows.push({
      source: u.acquisitionSource,
      campaign: u.acquisitionCampaign,
      isGuest: u.email.endsWith("@guest.local"),
      reviews,
    });
  }

  console.log(
    `Accounts created ${since.toISOString().slice(0, 10)} → ${until.toISOString().slice(0, 10)} ` +
      `(${rows.length} counted, ${users.length - rows.length} excluded)\n`
  );
  console.log(formatCohortTable(summarizeCohorts(rows, now)));
  console.log(
    "\nReturn rate = returned ÷ mature. Fewer than ~20 first-study learners in a cohort is noise, not a result."
  );

  // Reading after the trial: learners whose trial has ended without paying.
  const expired = await prisma.user.findMany({
    where: { subscriptionStatus: "trialing", trialEndsAt: { lt: now } },
    select: {
      email: true,
      trialEndsAt: true,
      readingSessions: { where: { startedAt: { gte: since } }, select: { startedAt: true } },
    },
  });
  const reading = summarizeReadingAfterTrial(
    expired
      .filter((u) => !excluded.has(u.email.toLowerCase()) && u.trialEndsAt)
      .map((u) => ({ trialEndedAt: u.trialEndsAt!, readingStarts: u.readingSessions.map((r) => r.startedAt) }))
  );
  console.log(
    `\nReading after the trial: ${reading.returnedToReading} of ${reading.expired} learners with an ended trial ` +
      `came back to Reading (${reading.readingDays} reading days in total).`
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
