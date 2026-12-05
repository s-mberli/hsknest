import { readFileSync } from "node:fs";
import { join } from "node:path";

import { Prisma, PrismaClient } from "@prisma/client";

import { isBadLead } from "../src/lib/glossGuard";

const prisma = new PrismaClient();

export type SeedWord = {
  term: string;
  translation: string;
  phonetic: string;
  metadata: Prisma.InputJsonValue;
};

type StoredSeedWord = {
  term: string;
  translation: string;
  phonetic: string | null;
  metadata: unknown;
  position: number;
};

// Everyday Conversations — functional speech for getting by day-to-day.
const zhEverydayWords: SeedWord[] = [
  { term: "请问", translation: "excuse me (may I ask)", phonetic: "qǐngwèn", metadata: { tones: [3, 4], pos: "phrase" } },
  { term: "没关系", translation: "it doesn't matter; no problem", phonetic: "méi guānxi", metadata: { tones: [2, 1, 0], pos: "phrase" } },
  { term: "不客气", translation: "you're welcome", phonetic: "bú kèqi", metadata: { tones: [2, 4, 0], pos: "phrase" } },
  { term: "对不起", translation: "sorry", phonetic: "duìbuqǐ", metadata: { tones: [4, 0, 3], pos: "phrase" } },
  { term: "可以", translation: "can; may; OK", phonetic: "kěyǐ", metadata: { tones: [3, 3], pos: "verb" } },
  { term: "帮忙", translation: "to help", phonetic: "bāngmáng", metadata: { tones: [1, 2], pos: "verb" } },
  { term: "多少钱", translation: "how much (money)", phonetic: "duōshao qián", metadata: { tones: [1, 0, 2], pos: "phrase" } },
  { term: "好吃", translation: "tasty; delicious", phonetic: "hǎochī", metadata: { tones: [3, 1], pos: "adjective" } },
  { term: "打电话", translation: "to make a phone call", phonetic: "dǎ diànhuà", metadata: { tones: [3, 4, 4], pos: "verb" } },
  { term: "见面", translation: "to meet (up)", phonetic: "jiànmiàn", metadata: { tones: [4, 4], pos: "verb" } },
  { term: "一起", translation: "together", phonetic: "yìqǐ", metadata: { tones: [4, 3], pos: "adverb" } },
  { term: "慢一点", translation: "a bit slower", phonetic: "màn yìdiǎn", metadata: { tones: [4, 4, 3], pos: "phrase" } },
  { term: "等一下", translation: "wait a moment", phonetic: "děng yíxià", metadata: { tones: [3, 2, 4], pos: "phrase" } },
  { term: "没问题", translation: "no problem", phonetic: "méi wèntí", metadata: { tones: [2, 4, 2], pos: "phrase" } },
  { term: "知道", translation: "to know", phonetic: "zhīdào", metadata: { tones: [1, 4], pos: "verb" } },
  { term: "喜欢", translation: "to like", phonetic: "xǐhuan", metadata: { tones: [3, 0], pos: "verb" } },
  { term: "想", translation: "to want; to think", phonetic: "xiǎng", metadata: { tones: [3], pos: "verb" } },
  { term: "需要", translation: "to need", phonetic: "xūyào", metadata: { tones: [1, 4], pos: "verb" } },
  { term: "厕所", translation: "toilet; restroom", phonetic: "cèsuǒ", metadata: { tones: [4, 3], pos: "noun" } },
  { term: "几点", translation: "what time", phonetic: "jǐ diǎn", metadata: { tones: [3, 3], pos: "phrase" } },
  { term: "多远", translation: "how far", phonetic: "duō yuǎn", metadata: { tones: [1, 3], pos: "phrase" } },
  { term: "怎么走", translation: "how do I get there", phonetic: "zěnme zǒu", metadata: { tones: [3, 0, 3], pos: "phrase" } },
  { term: "买单", translation: "to pay the bill", phonetic: "mǎidān", metadata: { tones: [3, 1], pos: "verb" } },
  { term: "便宜", translation: "cheap", phonetic: "piányi", metadata: { tones: [2, 0], pos: "adjective" } },
  { term: "太贵了", translation: "too expensive", phonetic: "tài guì le", metadata: { tones: [4, 4, 0], pos: "phrase" } },
  { term: "点菜", translation: "to order dishes", phonetic: "diǎncài", metadata: { tones: [3, 4], pos: "verb" } },
  { term: "还是", translation: "or (in questions); still", phonetic: "háishi", metadata: { tones: [2, 0], pos: "conjunction" } },
  { term: "当然", translation: "of course", phonetic: "dāngrán", metadata: { tones: [1, 2], pos: "adverb" } },
  { term: "再说一遍", translation: "say it again", phonetic: "zài shuō yí biàn", metadata: { tones: [4, 1, 2, 4], pos: "phrase" } },
  { term: "听不懂", translation: "can't understand (by ear)", phonetic: "tīng bu dǒng", metadata: { tones: [1, 0, 3], pos: "phrase" } },
];

// Reading the News — formal/media register for headlines and reporting.
const zhNewsWords: SeedWord[] = [
  { term: "政府", translation: "government", phonetic: "zhèngfǔ", metadata: { tones: [4, 3], pos: "noun" } },
  { term: "经济", translation: "economy", phonetic: "jīngjì", metadata: { tones: [1, 4], pos: "noun" } },
  { term: "发展", translation: "to develop; development", phonetic: "fāzhǎn", metadata: { tones: [1, 3], pos: "verb" } },
  { term: "国际", translation: "international", phonetic: "guójì", metadata: { tones: [2, 4], pos: "adjective" } },
  { term: "报道", translation: "to report; news report", phonetic: "bàodào", metadata: { tones: [4, 4], pos: "noun" } },
  { term: "增长", translation: "to grow; growth", phonetic: "zēngzhǎng", metadata: { tones: [1, 3], pos: "verb" } },
  { term: "表示", translation: "to express; to state", phonetic: "biǎoshì", metadata: { tones: [3, 4], pos: "verb" } },
  { term: "影响", translation: "to affect; influence", phonetic: "yǐngxiǎng", metadata: { tones: [3, 3], pos: "noun" } },
  { term: "市场", translation: "market", phonetic: "shìchǎng", metadata: { tones: [4, 3], pos: "noun" } },
  { term: "政策", translation: "policy", phonetic: "zhèngcè", metadata: { tones: [4, 4], pos: "noun" } },
  { term: "社会", translation: "society", phonetic: "shèhuì", metadata: { tones: [4, 4], pos: "noun" } },
  { term: "环境", translation: "environment", phonetic: "huánjìng", metadata: { tones: [2, 4], pos: "noun" } },
  { term: "企业", translation: "enterprise; company", phonetic: "qǐyè", metadata: { tones: [3, 4], pos: "noun" } },
  { term: "投资", translation: "to invest; investment", phonetic: "tóuzī", metadata: { tones: [2, 1], pos: "noun" } },
  { term: "贸易", translation: "trade", phonetic: "màoyì", metadata: { tones: [4, 4], pos: "noun" } },
  { term: "科技", translation: "science and technology", phonetic: "kējì", metadata: { tones: [1, 4], pos: "noun" } },
  { term: "教育", translation: "education", phonetic: "jiàoyù", metadata: { tones: [4, 4], pos: "noun" } },
  { term: "医疗", translation: "medical care", phonetic: "yīliáo", metadata: { tones: [1, 2], pos: "noun" } },
  { term: "危机", translation: "crisis", phonetic: "wēijī", metadata: { tones: [1, 1], pos: "noun" } },
  { term: "改革", translation: "reform", phonetic: "gǎigé", metadata: { tones: [3, 2], pos: "noun" } },
  { term: "领导", translation: "leader; to lead", phonetic: "lǐngdǎo", metadata: { tones: [3, 3], pos: "noun" } },
  { term: "会议", translation: "meeting; conference", phonetic: "huìyì", metadata: { tones: [4, 4], pos: "noun" } },
  { term: "宣布", translation: "to announce", phonetic: "xuānbù", metadata: { tones: [1, 4], pos: "verb" } },
  { term: "签署", translation: "to sign (an agreement)", phonetic: "qiānshǔ", metadata: { tones: [1, 3], pos: "verb" } },
  { term: "协议", translation: "agreement", phonetic: "xiéyì", metadata: { tones: [2, 4], pos: "noun" } },
  { term: "数据", translation: "data", phonetic: "shùjù", metadata: { tones: [4, 4], pos: "noun" } },
  { term: "预计", translation: "to estimate; to forecast", phonetic: "yùjì", metadata: { tones: [4, 4], pos: "verb" } },
  { term: "记者", translation: "reporter; journalist", phonetic: "jìzhě", metadata: { tones: [4, 3], pos: "noun" } },
  { term: "调查", translation: "investigation; survey", phonetic: "diàochá", metadata: { tones: [4, 2], pos: "noun" } },
  { term: "面临", translation: "to face; to be confronted with", phonetic: "miànlín", metadata: { tones: [4, 2], pos: "verb" } },
];

// Spanish — grammatical gender lives in metadata.
const esWords: SeedWord[] = [
  { term: "hola", translation: "hello", phonetic: "ˈo.la", metadata: { pos: "interjection" } },
  { term: "gracias", translation: "thank you", phonetic: "ˈɡɾa.sjas", metadata: { pos: "interjection" } },
  { term: "adiós", translation: "goodbye", phonetic: "aˈðjos", metadata: { pos: "interjection" } },
  { term: "agua", translation: "water", phonetic: "ˈa.ɣwa", metadata: { gender: "feminine", pos: "noun" } },
  { term: "casa", translation: "house", phonetic: "ˈka.sa", metadata: { gender: "feminine", pos: "noun" } },
  { term: "libro", translation: "book", phonetic: "ˈli.βɾo", metadata: { gender: "masculine", pos: "noun" } },
  { term: "amigo", translation: "friend", phonetic: "aˈmi.ɣo", metadata: { gender: "masculine", pos: "noun" } },
  { term: "escuela", translation: "school", phonetic: "esˈkwe.la", metadata: { gender: "feminine", pos: "noun" } },
  { term: "maestro", translation: "teacher", phonetic: "maˈes.tɾo", metadata: { gender: "masculine", pos: "noun" } },
  { term: "comer", translation: "to eat", phonetic: "koˈmeɾ", metadata: { pos: "verb" } },
  { term: "beber", translation: "to drink", phonetic: "beˈβeɾ", metadata: { pos: "verb" } },
  { term: "leer", translation: "to read", phonetic: "leˈeɾ", metadata: { pos: "verb" } },
  { term: "grande", translation: "big", phonetic: "ˈɡɾan.de", metadata: { pos: "adjective" } },
  { term: "pequeño", translation: "small", phonetic: "peˈke.ɲo", metadata: { pos: "adjective" } },
  { term: "bueno", translation: "good", phonetic: "ˈbwe.no", metadata: { pos: "adjective" } },
  { term: "familia", translation: "family", phonetic: "faˈmi.lja", metadata: { gender: "feminine", pos: "noun" } },
  { term: "España", translation: "Spain", phonetic: "esˈpa.ɲa", metadata: { gender: "feminine", pos: "noun" } },
  { term: "hoy", translation: "today", phonetic: "oi", metadata: { pos: "adverb" } },
  { term: "mañana", translation: "tomorrow", phonetic: "maˈɲa.na", metadata: { pos: "adverb" } },
  { term: "amar", translation: "to love", phonetic: "aˈmaɾ", metadata: { pos: "verb" } },
];

/** Load a prepared vocabulary file from prisma/data/<dir> as SeedWords. */
function loadWords(dir: string, file: string): SeedWord[] {
  const path = join(__dirname, "data", dir, `${file}.json`);
  const raw = readFileSync(path, "utf8");
  return JSON.parse(raw) as SeedWord[];
}

/** Create the language if missing, keeping its name in sync. */
async function upsertLanguage(code: string, name: string) {
  return prisma.language.upsert({
    where: { code },
    update: { name },
    create: { code, name },
  });
}

/** How many progress rows hang off a list's words (0 = safe to replace). */
async function progressCount(listId: string, db: PrismaClient = prisma): Promise<number> {
  return db.userProgress.count({
    where: { word: { wordListId: listId } },
  });
}

/** Delete a seeded list plus its ReviewLog rows (no FK, cleared by hand). */
async function deleteSeededList(listId: string, db: PrismaClient = prisma) {
  const words = await db.word.findMany({
    where: { wordListId: listId },
    select: { id: true },
  });
  await db.$transaction([
    db.reviewLog.deleteMany({
      where: { wordId: { in: words.map((w) => w.id) } },
    }),
    // Cascade handles words + their UserProgress.
    db.wordList.delete({ where: { id: listId } }),
  ]);
}

/** JSON.stringify with sorted object keys, for order-insensitive comparison. */
function stableStringify(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`;
  }
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`);
    return `{${entries.join(",")}}`;
  }
  return JSON.stringify(value);
}

/**
 * Compare every incoming word with its term-matched stored row. Extra stored
 * terms are intentionally ignored because a progress-preserving refresh keeps
 * retired terms rather than deleting them.
 */
export function seedContentMatches(
  existingWords: readonly StoredSeedWord[],
  incomingWords: readonly SeedWord[]
): boolean {
  const byTerm = new Map<string, StoredSeedWord[]>();
  for (const word of existingWords) {
    const matches = byTerm.get(word.term);
    if (matches) matches.push(word);
    else byTerm.set(word.term, [word]);
  }

  return incomingWords.every((incoming, position) => {
    const matches = byTerm.get(incoming.term);
    if (!matches || matches.length !== 1) return false;
    const stored = matches[0];
    return (
      stored.position === position &&
      stored.translation === incoming.translation &&
      (stored.phonetic ?? "") === incoming.phonetic &&
      stableStringify(stored.metadata) === stableStringify(incoming.metadata)
    );
  });
}

async function sameSeedContent(
  listId: string,
  words: SeedWord[],
  db: PrismaClient = prisma
): Promise<boolean> {
  const existingWords = await db.word.findMany({
    where: { wordListId: listId },
    select: { position: true, term: true, translation: true, phonetic: true, metadata: true },
  });
  return seedContentMatches(existingWords, words);
}

/**
 * Update an existing list's words in place, matched by term, instead of
 * deleting the list. Preserves Word ids so UserProgress/ReviewLog rows
 * (which reference wordId) survive a content refresh. Terms no longer
 * present in the incoming dataset are left alone rather than deleted —
 * an in-place refresh should never be the thing that removes data. Retired
 * rows are moved after the incoming range in deterministic old-position order
 * so their retained data cannot collide with compacted incoming positions.
 */
async function refreshListInPlace(
  listId: string,
  words: SeedWord[],
  db: PrismaClient = prisma
) {
  const existingWords = await db.word.findMany({
    where: { wordListId: listId },
    select: { id: true, term: true, translation: true, phonetic: true, metadata: true, position: true },
  });
  const byTerm = new Map(existingWords.map((w) => [w.term, w]));

  let updated = 0;
  let created = 0;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const existing = byTerm.get(w.term);
    if (!existing) {
      await db.word.create({
        data: {
          term: w.term,
          translation: w.translation,
          phonetic: w.phonetic,
          metadata: w.metadata,
          wordListId: listId,
          position: i,
        },
      });
      created++;
      continue;
    }
    const same =
      existing.translation === w.translation &&
      (existing.phonetic ?? "") === w.phonetic &&
      stableStringify(existing.metadata) === stableStringify(w.metadata) &&
      existing.position === i;
    if (same) continue;
    await db.word.update({
      where: { id: existing.id },
      data: {
        translation: w.translation,
        phonetic: w.phonetic,
        metadata: w.metadata,
        position: i,
      },
    });
    updated++;
  }

  const incomingTerms = new Set(words.map((w) => w.term));
  const orphaned = existingWords
    .filter((w) => !incomingTerms.has(w.term))
    .sort(
      (a, b) =>
        a.position - b.position ||
        (a.term < b.term ? -1 : a.term > b.term ? 1 : 0) ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    );
  for (let i = 0; i < orphaned.length; i++) {
    const word = orphaned[i];
    const position = words.length + i;
    if (word.position === position) continue;
    await db.word.update({
      where: { id: word.id },
      data: { position },
    });
  }
  if (orphaned.length > 0) {
    console.warn(
      `[seed] ${orphaned.length} word(s) in listId=${listId} no longer appear in the source ` +
        `data and were left in place (not deleted) to avoid losing progress: ` +
        orphaned.slice(0, 5).map((w) => w.term).join(", ") +
        (orphaned.length > 5 ? ", …" : "")
    );
  }
  return { updated, created };
}

/**
 * Idempotently seed a word list, refreshing outdated content:
 * - missing → create with words;
 * - exists with every incoming term matching → current, no-op;
 * - exists with different content, no progress recorded against it → replace
 *   (delete old, create new) — cheap and fine, nothing to lose;
 * - exists with different content AND real progress recorded → refresh in
 *   place instead (see refreshListInPlace) so UserProgress/ReviewLog survive.
 *   (Regression note: this list previously always deleted-and-recreated on
 *   any content change, silently wiping every user's SRS history for that
 *   list on the next AUTO_SEED boot after a data-only content update — see
 *   audits/hsk-gloss-audit-2026-08.md's incident addendum, 2026-08-26. A
 *   progressCount() helper existed for exactly this check but was never
 *   wired in.)
 */
export async function seedList(
  languageId: string,
  name: string,
  description: string,
  words: SeedWord[],
  db: PrismaClient = prisma
) {
  const existing = await db.wordList.findFirst({
    where: { languageId, name, createdById: null },
    select: { id: true },
  });

  if (existing) {
    if (
      (await sameSeedContent(existing.id, words, db))
    ) {
      return; // current
    }
    const progress = await progressCount(existing.id, db);
    if (progress === 0) {
      await deleteSeededList(existing.id, db);
      console.log(`Replacing outdated list: ${name}`);
    } else {
      const { updated, created } = await refreshListInPlace(existing.id, words, db);
      console.log(
        `Refreshed in place (${progress} progress row(s) preserved): ${name} ` +
          `— ${updated} updated, ${created} added`
      );
      return;
    }
  }

  const list = await db.wordList.create({
    data: { name, description, isPublic: true, languageId },
    select: { id: true },
  });

  await db.word.createMany({
    data: words.map((w, i) => ({
      term: w.term,
      translation: w.translation,
      phonetic: w.phonetic,
      metadata: w.metadata as Prisma.InputJsonValue,
      wordListId: list.id,
      position: i,
    })),
  });
  console.log(`Seeded: ${name} (${words.length} words)`);
}

type SeedSentence = {
  text: string;
  translation: string;
  source: string;
  terms: string[];
  phonetic?: string;
  metadata: Prisma.InputJsonValue;
};

/**
 * Idempotently seed example sentences for a language and link each one to
 * every seeded word matching its terms (SentenceWord powers sentence
 * practice crediting word progress). Sentences carry no per-user state, so
 * outdated content is simply wiped and recreated.
 *
 * Word↔sentence links are always refreshed, independent of whether the
 * sentence rows themselves changed: `seedList` replaces a word list (new
 * row ids, cascade-deleting that list's SentenceWord rows) whenever its
 * sampled content drifts, which can happen on a totally separate boot from
 * the last sentence reseed. Gating the relink on "did sentence text change"
 * left replaced lists permanently orphaned from their example sentences —
 * this now self-heals every boot instead.
 */
async function seedSentences(languageId: string, sentences: SeedSentence[]) {
  const existingCount = await prisma.sentence.count({ where: { languageId } });
  let rowsCurrent = existingCount === sentences.length;
  if (rowsCurrent) {
    const sample = sentences[Math.floor(sentences.length / 2)];
    const match = sample
      ? await prisma.sentence.findUnique({
          where: { languageId_text: { languageId, text: sample.text } },
          select: { translation: true, phonetic: true },
        })
      : null;
    // Re-seed when the reading is missing too, so adding pinyin refreshes an
    // already-seeded dev DB (production reseeds are gated by the seed marker).
    rowsCurrent = !!(
      sample &&
      match &&
      match.translation === sample.translation &&
      (match.phonetic ?? null) === (sample.phonetic ?? null)
    );
  }

  if (!rowsCurrent) {
    await prisma.sentence.deleteMany({ where: { languageId } });
    await prisma.sentence.createMany({
      data: sentences.map((s) => ({
        languageId,
        text: s.text,
        translation: s.translation,
        source: s.source,
        phonetic: s.phonetic,
        metadata: s.metadata,
      })),
    });
  }

  // term → word ids across all seeded lists in this language. Always
  // re-derived from the current live Word rows (see doc comment above).
  const words = await prisma.word.findMany({
    where: { wordList: { languageId, createdById: null } },
    select: { id: true, term: true },
  });
  const byTerm = new Map<string, string[]>();
  for (const w of words) {
    const ids = byTerm.get(w.term);
    if (ids) ids.push(w.id);
    else byTerm.set(w.term, [w.id]);
  }

  const seeded = await prisma.sentence.findMany({
    where: { languageId },
    select: { id: true, text: true },
  });
  const idByText = new Map(seeded.map((s) => [s.text, s.id]));

  const links: { sentenceId: string; wordId: string }[] = [];
  for (const s of sentences) {
    const sentenceId = idByText.get(s.text);
    if (!sentenceId) continue;
    for (const term of s.terms) {
      for (const wordId of byTerm.get(term) ?? []) {
        links.push({ sentenceId, wordId });
      }
    }
  }

  await prisma.sentenceWord.deleteMany({ where: { sentence: { languageId } } });
  // SQLite variable limit — insert in chunks.
  for (let i = 0; i < links.length; i += 5000) {
    await prisma.sentenceWord.createMany({ data: links.slice(i, i + 5000) });
  }
  console.log(`Seeded sentences: ${sentences.length} (${links.length} word links)`);
}

// New HSK 3.0 (November 2025 syllabus, effective July 2026) levels + general
// frequency lists. File names map to prisma/data/hsk/<file>.json built from
// complete-hsk-vocabulary (MIT).
const ZH_LISTS: { file: string; name: string; description: string }[] = [
  { file: "new1", name: "HSK 1 — Foundation", description: "300 words (November 2025 official syllabus)." },
  { file: "new2", name: "HSK 2 — Elementary", description: "200 words for early elementary Chinese." },
  { file: "new3", name: "HSK 3 — Intermediate", description: "500 words for intermediate learners." },
  { file: "new4", name: "HSK 4 — Upper Intermediate", description: "1,000 words for richer expression and experiences." },
  { file: "new5", name: "HSK 5 — Advanced", description: "1,600 words for news, culture, and detailed discussion." },
  { file: "new6", name: "HSK 6 — Proficient", description: "1,800 words approaching full working fluency." },
  { file: "new7", name: "HSK 7–9 — Mastery", description: "5,600 words for near-native reading (November 2025 standard)." },
  { file: "freq100", name: "Top 100 Most Common Words", description: "The 100 highest-frequency words — the fastest possible start." },
  { file: "freq1000", name: "Top 1000 Most Common Words", description: "The 1000 highest-frequency words, ordered by real-world usage." },
];

// HSK 2.0 list names that no longer exist in the 2021 lineup.
const RETIRED_ZH_LISTS = ["HSK 6 — Mastery"];

/**
 * Retire a seeded list whose name left the lineup: always delete.
 */
async function retireSeededList(name: string) {
  const list = await prisma.wordList.findFirst({
    where: { name, createdById: null },
    select: { id: true },
  });
  if (!list) return;

  // Forcefully delete it, ignoring progress (as requested).
  await deleteSeededList(list.id);
  console.log(`Forcefully removed retired list: ${name}`);
}

/**
 * Load and apply curated overrides for a list (e.g., curated/new1.json).
 * Merges translation, phonetic and metadata.meanings if present. Returns modified copy.
 * Tripwire: an override whose LEAD meaning is dictionary plumbing or a
 * proper-noun reading is applied anyway but logged loudly — that pattern
 * previously shipped cards like 联想="Lenovo" (see
 * audits/hsk-gloss-audit-2026-08.md, systemic finding 2). The compile step
 * (scripts/compile-curated-glosses.ts) guards against this at write time;
 * this check catches regressions from hand-edits.
 */
function applyCuratedOverrides(file: string, words: SeedWord[]): SeedWord[] {
  try {
    const curatedPath = join(__dirname, "data/hsk/curated", `${file}.json`);
    const curatedRaw = readFileSync(curatedPath, "utf-8");
    const curated: Record<string, { translation?: string; phonetic?: string; meanings?: unknown }> = JSON.parse(curatedRaw);
    if (Object.keys(curated).length === 0) return words;
    return words.map((w) => {
      const override = curated[w.term];
      if (!override) return w;
      const meanings = Array.isArray(override.meanings)
        ? (override.meanings as { gloss: string; reading?: string }[])
        : undefined;
      if (meanings && meanings.length > 0) {
        const lead = meanings[0];
        if (isBadLead(lead, w.phonetic || undefined)) {
          console.warn(
            `[curated-guard] ${file}:${w.term} override leads with a suspect gloss ` +
              `"${lead.gloss}" — run scripts/compile-curated-glosses.ts or fix by hand`
          );
        }
      }
      return {
        ...w,
        translation: override.translation ?? w.translation,
        // Pinyin correction for the learner-facing reading (e.g. 东西 dōng xi).
        phonetic: override.phonetic ?? w.phonetic,
        metadata: meanings
          ? { ...(typeof w.metadata === 'object' && w.metadata !== null ? w.metadata : {}), meanings }
          : w.metadata,
      };
    });
  } catch {
    // File not found or parse error — return unchanged words.
    return words;
  }
}

async function main() {
  // Clean up any legacy lists left over from previous seed runs.
  const legacyLists = await prisma.wordList.findMany({
    where: { name: { endsWith: " (legacy)" } },
    select: { id: true, name: true },
  });
  for (const list of legacyLists) {
    await deleteSeededList(list.id);
    console.log(`Deleted legacy list: ${list.name}`);
  }

  // Retired test content — drop from any existing DB.
  await retireSeededList("Everyday Mandarin Starter");
  for (const name of RETIRED_ZH_LISTS) {
    await retireSeededList(name);
  }

  const zh = await upsertLanguage("zh", "Mandarin Chinese");

  for (const { file, name, description } of ZH_LISTS) {
    const words = loadWords("hsk", file);
    const wordsWithCuration = applyCuratedOverrides(file, words);
    await seedList(zh.id, name, description, wordsWithCuration);
  }

  await seedList(
    zh.id,
    "Everyday Conversations",
    "Practical phrases for shops, directions, and small talk.",
    zhEverydayWords
  );
  await seedList(
    zh.id,
    "Reading the News",
    "Formal media vocabulary for headlines and reporting.",
    zhNewsWords
  );

  const ZH_THEMATIC_LISTS = [
    { file: "greetings", name: "Chinese Greetings", description: "Basic greetings and polite expressions in Mandarin." },
    { file: "numbers", name: "Chinese Numbers & Time", description: "Numbers, calendar terms, and time expressions in Chinese." },
    { file: "family", name: "Chinese Family & People", description: "Essential vocabulary for family members and relationships." },
    { file: "food", name: "Chinese Food & Drink", description: "Common food, beverages, and basic dining terms in Chinese." },
    { file: "colors", name: "Chinese Colors & Basics", description: "Colors and fundamental everyday descriptors in Mandarin." },
  ];

  for (const { file, name, description } of ZH_THEMATIC_LISTS) {
    await seedList(zh.id, name, description, loadWords("zh", file));
  }

  const zhSentences = JSON.parse(
    readFileSync(join(__dirname, "data", "hsk", "sentences.json"), "utf8")
  ) as SeedSentence[];
  await seedSentences(zh.id, zhSentences);

  const es = await upsertLanguage("es", "Spanish");
  await seedList(
    es.id,
    "Everyday Spanish Starter",
    "A first set of common Spanish words and phrases.",
    esWords
  );

  const de = await upsertLanguage("de", "German");

  const DE_LISTS = [
    { file: "greetings", name: "German Greetings", description: "Greetings and polite everyday phrases in German." },
    { file: "numbers", name: "German Numbers & Time", description: "Learn to count and talk about time in German." },
    { file: "family", name: "German Family & People", description: "Common words for family members and people." },
    { file: "food", name: "German Food & Drink", description: "Everyday food items, beverages, and dining vocabulary." },
    { file: "colors", name: "German Colors & Basics", description: "Essential colors and simple descriptive terms." },
    { file: "a1", name: "A1 Essentials", description: "Core verbs, pronouns, and fundamental nouns for German A1 level." },
    { file: "freq100", name: "German Top 100", description: "The 100 most frequent German words by corpus occurrence." },
  ];

  for (const { file, name, description } of DE_LISTS) {
    await seedList(de.id, name, description, loadWords("de", file));
  }

  console.log("Seed complete.");
}

if (require.main === module) {
  main()
    .catch((e) => {
      console.error(e);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
