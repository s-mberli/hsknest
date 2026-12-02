import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";

import { requirePaidUser } from "@/lib/apiRoute";
import { computeDailyCaps, toCards, type QueueCard } from "@/lib/buildQueue";
import { DUE_STATES } from "@/lib/horizon";
import { targetLangFilter } from "@/lib/langScope";
import type { CardState } from "@/lib/srs";
import { weightedInterleave } from "@/lib/listPriority";
import { prisma } from "@/lib/prisma";
import { gameGloss } from "@/lib/meanings";
import { buildChoices } from "@/lib/quizChoices";
import { starterWordWhere, withStarterOrder } from "@/lib/starterOrder";
import { parseQueueQuery, scopeToWordWhere } from "@/lib/studyScope";
import { startOfLocalDay } from "@/lib/utils";
import { practiceWordIdsSchema } from "@/lib/validation";
import { visibleListWhere } from "@/lib/ownership";

/**
 * Attach one example sentence per card, drawn from the seeded
 * Sentence/SentenceWord links OR from Word.metadata.encounterSentence
 * (set when a word was added from Reading Mode). Cards without a linked
 * sentence are left unchanged.
 * Runs for every queue — game/practice modes simply ignore card.sentence.
 *
 * @param rand - RNG function for random selection (injectable for deterministic tests)
 */
export async function attachSentences(_url: URL, cards: QueueCard[], rand: () => number = Math.random): Promise<QueueCard[]> {
  if (cards.length === 0) return cards;

  // 1. Try seeded SentenceWord links first
  const links = await prisma.sentenceWord.findMany({
    where: { wordId: { in: cards.map((c) => c.wordId) } },
    select: {
      wordId: true,
      sentence: {
        select: { text: true, translation: true, phonetic: true, source: true },
      },
    },
  });
  const byWord = new Map<string, typeof links>();
  for (const link of links) {
    const list = byWord.get(link.wordId);
    if (list) list.push(link);
    else byWord.set(link.wordId, [link]);
  }

  // 2. For cards without a seeded sentence, check encounterSentence in metadata
  const unsentencedWordIds = cards.filter(c => !byWord.has(c.wordId)).map(c => c.wordId);
  const encounterSentences: Map<string, string> = new Map();
  if (unsentencedWordIds.length > 0) {
    const words = await prisma.word.findMany({
      where: { id: { in: unsentencedWordIds } },
      select: { id: true, metadata: true },
    });
    for (const w of words) {
      const meta = w.metadata as Record<string, unknown> | null;
      const enc = meta?.encounterSentence;
      if (typeof enc === "string" && enc.length > 0) {
        encounterSentences.set(w.id, enc);
      }
    }
  }

  for (const card of cards) {
    // Prefer seeded sentence
    const options = byWord.get(card.wordId);
    if (options && options.length > 0) {
      card.sentence = options[Math.floor(rand() * options.length)].sentence;
      continue;
    }
    // Fall back to encounter sentence from reading
    const enc = encounterSentences.get(card.wordId);
    if (enc) {
      card.sentence = { text: enc, translation: "", phonetic: null, source: "reading" };
    }
  }
  return cards;
}

/**
 * Quiz modes attach 4 shuffled answer options per card. ?choices=meaning
 * (legacy "1") draws options from translations; ?choices=reading draws from
 * readings (phonetic) for the pronunciation quiz. Distractors come from other
 * words the user is studying in the same language. No-op without ?choices.
 */
async function attachChoices(
  url: URL,
  cards: QueueCard[],
  userId: string
): Promise<QueueCard[]> {
  const choicesParam = url.searchParams.get("choices");
  const choiceMode =
    choicesParam === "reading"
      ? "reading"
      : choicesParam === "meaning" || choicesParam === "1"
        ? "meaning"
        : null;

  if (!choiceMode || cards.length === 0) return cards;

  const byLanguage = new Map<string, string[]>();
  for (const langCode of new Set(cards.map((c) => c.languageCode))) {
    const pool = await prisma.word.findMany({
      where: {
        wordList: { language: { code: langCode } },
        progress: { some: { userId } },
      },
      select: { translation: true, phonetic: true, metadata: true },
      take: 400,
    });
    const values = pool
      .map((w) =>
        // gameGloss keeps quiz options short and parenthetical-free; the
        // client's answerOf() builds the same string.
        choiceMode === "reading" ? w.phonetic ?? "" : gameGloss(w)
      )
      .filter((v) => v.length > 0);
    byLanguage.set(langCode, [...new Set(values)]);
  }
  for (const card of cards) {
    // Reading quiz can only test cards that have a reading.
    const correct =
      choiceMode === "reading" ? card.phonetic : gameGloss(card);
    if (!correct) continue;
    card.choices = buildChoices(correct, byLanguage.get(card.languageCode) ?? []);
  }
  return cards;
}

/** How many upcoming new words the session-complete screen previews. */
const NEW_PREVIEW_COUNT = 5;

// Include chain so each card carries its language code for TTS.
const WORD_INCLUDE = {
  word: { include: { wordList: { include: { language: true } } } },
} as const;

/**
 * The learner's next new cards in introduction order. The seeded HSK 1 list
 * introduces a small starter set (你好, 谢谢, …) before its frequency order.
 * Those words can sit beyond the position window, so the learner's still-NEW
 * starter rows are fetched separately and merged — see src/lib/starterOrder.ts.
 * Stored positions and schedules are untouched. Shared by the queue and the
 * session-complete preview so both always agree on "what comes next".
 */
async function nextNewRows(
  userId: string,
  queueWhere: Prisma.UserProgressWhereInput,
  rankByListId: Map<string, number>,
  take: number
) {
  const [windowRows, starterRows] = await Promise.all([
    prisma.userProgress.findMany({
      where: { userId, state: "NEW", ...queueWhere },
      orderBy: { word: { position: "asc" } },
      take: Math.max(take * 10, 100),
      include: WORD_INCLUDE,
    }),
    prisma.userProgress.findMany({
      where: { userId, state: "NEW", ...queueWhere, word: starterWordWhere },
      include: WORD_INCLUDE,
    }),
  ]);
  return weightedInterleave(withStarterOrder(windowRows, starterRows), rankByListId, take);
}

export async function GET(req: Request) {
  const userId = await requirePaidUser();
  if (userId instanceof NextResponse) return userId;

  const url = new URL(req.url);
  const rawWordIds = url.searchParams.get("wordIds");
  const selection = rawWordIds === null ? null : practiceWordIdsSchema.safeParse(rawWordIds);
  if (selection && (!selection.success || url.searchParams.get("mode") !== "practice")) {
    return NextResponse.json({ error: "Invalid Practice word selection" }, { status: 400 });
  }
  const { limit, scope } = parseQueueQuery(url.searchParams);
  // Scope is validated against user's visible lists/languages; worst case is an empty queue.
  const scopeWhere = await scopeToWordWhere(scope, userId);

  const now = new Date();
  const dayStart = startOfLocalDay(now);

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { dailyNewWords: true, assumedCheckPerDay: true, targetLanguageId: true },
  });
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const capLangFilter = targetLangFilter(user.targetLanguageId);
  // Sentence mode only makes sense for words with a usable example sentence —
  // either a seeded Sentence/SentenceWord link OR an encounter sentence stored
  // in metadata (from Reading Mode "Add to vocabulary").  Pure narrowing
  // filter; scheduling is untouched.
  const sentenceFilter =
    url.searchParams.get("sentences") === "1"
      ? [
          {
            OR: [
              { word: { sentences: { some: {} } } },
              // SQLite/MySQL take a dot-notation string path, not the
              // Postgres-only string[] form — an array here throws a
              // PrismaClientValidationError and 500s the whole queue
              // whenever ?sentences=1 is passed.
              { word: { metadata: { path: "$.encounterSentence", not: "" } } },
            ],
          },
        ]
      : [];
  const queueWhere = {
    AND: [scopeWhere, capLangFilter, ...sentenceFilter],
  };

  const wordInclude = WORD_INCLUDE;

  // Practice/refresh mode: study already-learned words beyond the daily quota
  // without touching the schedule. Ignores caps entirely; excludes NEW/ASSUMED.
  // Deliberately NOT `DUE_STATES` — this is "everything practiceable"
  // (DUE_STATES + MASTERED), a different concept from "due right now".
  if (url.searchParams.get("mode") === "practice") {
    const practice = await prisma.userProgress.findMany({
      where: {
        userId,
        state: { in: ["LEARNING", "REVIEW", "LAPSED", "MASTERED"] },
        ...queueWhere,
        ...(selection?.success ? {
          wordId: { in: selection.data },
          AND: [
            ...queueWhere.AND,
            { word: { wordList: {
              ...visibleListWhere(userId),
              hiddenBy: { none: { userId } },
              ...(scope.listIds ? { id: { in: scope.listIds } } : {}),
              ...(scope.languageId ? { languageId: scope.languageId } : {}),
            } } },
          ],
        } : {}),
      },
      orderBy: { dueAt: "asc" },
      take: selection?.success ? selection.data.length : limit,
      include: wordInclude,
    });
    const practiceCards = toCards(practice, "practice");
    return NextResponse.json({
      cards: await attachSentences(url, await attachChoices(url, practiceCards, userId)),
      counts: { due: 0, newAllowedToday: 0, checksAllowedToday: 0 },
      retryOmitted: selection?.success ? selection.data.length - practice.length : 0,
    });
  }

  // Session-complete preview: the next few new words in the order the queue
  // will introduce them, regardless of today's cap, so finishing a session
  // ends with a concrete "here's what's next". Read-only; nothing is scheduled.
  if (url.searchParams.get("preview") === "new") {
    if (user.dailyNewWords === 0) return NextResponse.json({ words: [] });
    const ranks = await prisma.listPriority.findMany({
      where: { userId },
      select: { wordListId: true, rank: true },
    });
    const rows = await nextNewRows(
      userId,
      queueWhere,
      new Map(ranks.map((r) => [r.wordListId, r.rank])),
      NEW_PREVIEW_COUNT
    );
    return NextResponse.json({ words: rows.map((r) => ({ term: r.word.term })) });
  }

  // 1. Due reviews — never blocked by daily caps.
  const due = await prisma.userProgress.findMany({
    where: {
      userId,
      dueAt: { lte: now },
      state: { in: [...DUE_STATES] as CardState[] },
      ...queueWhere,
    },
    orderBy: { dueAt: "asc" },
    take: limit,
    include: wordInclude,
  });

  const { newIntroducedToday, assumedCheckedToday } = await computeDailyCaps(
    userId,
    dayStart,
    capLangFilter
  );

  const checksAllowedToday = Math.max(
    0,
    user.assumedCheckPerDay - assumedCheckedToday
  );
  const newAllowedToday = Math.max(0, user.dailyNewWords - newIntroducedToday);

  // Per-user "Studying" list priority order. Prisma can't orderBy a per-user
  // rank stored in a separate table, so we over-fetch a window of candidates
  // (already ordered by word.position asc) and re-sort in JS — see
  // src/lib/listPriority.ts for the rationale and the pure sort helper.
  const priorityRows = await prisma.listPriority.findMany({
    where: { userId },
    orderBy: { rank: "asc" },
    select: { wordListId: true, rank: true },
  });
  const rankByListId = new Map(priorityRows.map((p) => [p.wordListId, p.rank]));

  // 2. Assumed checks — mixed across studying lists by weighted ratio (a
  // low-priority list still gets airtime; `weightedInterleave` handles the
  // linear N:(N-1):…:1 split + round-robin). Over-fetch a generous window so
  // every studying list has candidates in the pool.
  let remaining = limit - due.length;
  const checksTake = Math.min(remaining, checksAllowedToday);
  const checks =
    remaining > 0 && checksAllowedToday > 0
      ? weightedInterleave(
          await prisma.userProgress.findMany({
            where: { userId, state: "ASSUMED", ...queueWhere },
            orderBy: { word: { position: "asc" } },
            take: Math.max(checksTake * 10, 100),
            include: wordInclude,
          }),
          rankByListId,
          checksTake
        )
      : [];

  // 3. New cards — same weighted multi-list mixing as the checks above.
  remaining = limit - due.length - checks.length;
  const freshTake = Math.min(remaining, newAllowedToday);
  // The seeded HSK 1 list introduces a small starter set (你好, 谢谢, …) before
  // its frequency order — see nextNewRows / src/lib/starterOrder.ts.
  const fresh =
    remaining > 0 && newAllowedToday > 0
      ? await nextNewRows(userId, queueWhere, rankByListId, freshTake)
      : [];

  const cards: QueueCard[] = [
    ...toCards(due, "review"),
    ...toCards(checks, "check"),
    ...toCards(fresh, "new"),
  ];

  return NextResponse.json({
    cards: await attachSentences(url, await attachChoices(url, cards, userId)),
    counts: {
      due: due.length,
      newAllowedToday,
      checksAllowedToday,
    },
  });
}
