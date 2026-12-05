# HSK Nest Releases

Work-in-progress tracking for releases and roadmap. **Unreleased** items are confirmed bugs or planned features under active consideration. **Someday** is a flexible pool of ideas with no commitment — nothing there is slated or scoped.

Solo dev: no GitHub-issues overhead, no artificial milestones. Items move up when done; this file is the single source of truth.

---

## Unreleased (next)

- Cleaner Study screen. The small idle dot above the card is gone (the grade
  pill still appears briefly after each grade). Gesture hints now show only
  for the first ten cards a learner works through in this browser: the swipe
  legend under the card and the "tap to reveal" line on new words. The
  recall prompts "Say it first" and "What does it mean?" stay, and the
  "Grade yourself — swipe or use arrows" line and the extra new-word lines
  are removed.

---

## v0.4.0 — 2026-12-05

- FSRS: a forgotten card's new stability now follows the FSRS-5 post-lapse
  formula, which includes a "− 1" the code was missing. Forgotten cards come
  back sooner (example: on-time lapse of a 10-day card, 4 → 2 days).
- Vocabulary corrections (curated overrides, applied by the seed refresh
  without touching progress): 东西 dōng xi "thing; stuff" (was dōng xī with
  an etymology note), 日 "day; date" (was "sun"), HSK 2 得 de, the
  complement particle (was dé "to obtain"). Curated overrides can now
  correct pinyin as well as meanings.
- Pinyin follows the HSK syllabus spelling for tone changes and neutral
  tones: 一些 yì xiē, 一半 yí bàn, 一点儿 yì diǎn r, 一下 yí xià, 一起 yì qǐ,
  一会儿 yí huì r, 不要 bú yào, 不客气 bú kè qi, 不错 bú cuò, 多少 duō shao,
  妻子 qī zi. 女孩儿/小孩儿/男孩儿 show "girl"/"child"/"boy" without the
  "erhua variant of …" dictionary note.

- **FSRS scheduling uses the real time since the last review.** Previously
  every review was priced as if it happened exactly on its due date, so a
  card remembered after a long gap got too short a next interval (e.g. Good
  after 30 days on a 10-day card: 33 days, now 68). Reviews on the due date
  schedule exactly as before; early reviews gain a little less. This changes
  upcoming intervals for FSRS learners who review late. SM-2 and Leitner are
  unchanged.
- Reading stays free after the trial, including "Add to deck" (decision
  2026-12-03). For learners who can't study yet, adding a word says how many
  words are waiting and that a plan unlocks studying them; nothing is
  blocked. `scripts/acquisition-cohorts.ts` now also reports how many
  learners with an ended trial come back to Reading.

- Billing follows Stripe's current state: every webhook reconciles from the
  customer's live subscriptions instead of the event snapshot, so delayed or
  replayed events can no longer cancel a newer paid subscription or restore a
  canceled one, and confirmation/survey emails go out only on a real change.
  Events are matched through the stored Stripe customer; metadata can't move
  billing between accounts.
- `unpaid` subscriptions (Stripe has stopped retrying) now lose access; only
  `past_due` keeps it during retries.
- Checkout refuses a second subscription ("Manage it in Settings → Billing"),
  concurrent clicks share one session, and unpaid sessions expire after ~30
  minutes instead of 24 hours.
- Deleting an account first cancels any live Stripe subscription and expires
  open checkouts; if Stripe can't confirm, nothing is deleted and the
  message says why.
- Saving a guest account is atomic: of two concurrent saves only one wins
  (the other gets 409 and its Stripe checkout is expired), the verification
  token is written in the same transaction, and sessions issued before the
  save are revoked. Previously a second save could re-point the first
  verification token at a different email.
- Guest pruning re-checks each guest inside its delete transaction, so a
  guest who saves their account, reviews or reads after selection is kept.
- "Sign in instead" on an email that already has an account now says that
  the guest progress stays behind (no merge exists), labelled "Sign in
  anyway".
- Starting as a guest in two tabs at once no longer creates two guests.
- A failed review never turns a card `MASTERED`, even with a low mastery
  threshold.
- A stale or invalid study scope (deleted list, foreign language) gives an
  empty queue instead of an unscoped one.
- Settings lists only seeded languages and your own, not other users'
  private languages.
- Marking a card introduced today as "known" no longer reopens a new-word
  slot; resetting weak words also clears FSRS memory.

- Phone bottom navigation is `fixed` to the viewport instead of `sticky`, so it
  no longer rides along while the mobile browser toolbar collapses or the page
  bounces. A spacer keeps the last row of each page visible above it, and the
  bar respects the home-indicator inset where the browser reports one.
- First-touch acquisition: the first campaign-tagged link a visitor arrives
  from (`utm_source`/`ref` + `utm_campaign`) is kept in local storage and
  saved on the account at guest start or signup, as
  `User.acquisitionSource` / `User.acquisitionCampaign` (nullable; additive
  migration, no backfill). Later tagged visits still update the last-touch
  values that Umami events carry, unchanged. Privacy page updated.
- `/quiz` is a campaign short link: it redirects (307) to the homepage with
  campaign labels, and `/quiz?v=<n>` adds the number, so those visits are
  attributed. Visitors get the normal first-run flow.
- `scripts/acquisition-cohorts.ts`: read-only, aggregate report per cohort of
  first study and return on a later UTC day within 7 days. Excludes
  `ADMIN_EMAIL` and `COHORT_EXCLUDE_EMAILS`.

- `docker-compose.yml` publishes the app on `127.0.0.1:3000` instead of all
  interfaces, so it is only reachable through a reverse proxy on the same host
  (or Coolify's Traefik). **Self-hosters** who opened `http://<server-ip>:3000`
  directly from another device need to put a reverse proxy in front, or change
  the line back to `"3000:3000"` on a trusted network.
- Phone tap targets are at least 44px: session exit, the card speaker
  buttons, the report-word flag, the guest "Save my progress" banner buttons
  and the onboarding "Back" link. Icons keep their size.
- Onboarding level and language choices announce their selected state to
  screen readers (`aria-pressed`).
- The onboarding level picker explains HSK: "HSK is the official Chinese
  proficiency scale, from 1 (beginner) to 9."
- Onboarding no longer continues when the chosen level could not be set up.
  It shows an error and stays on the picker, instead of starting on HSK 1.
- Saving a guest account with an email that already has an account now
  offers "Sign in instead" in the error message.
- Pricing page no longer says "Lock in this price forever".
- The finished-reviews screen says "Nothing left to review right now."
  instead of "Your spaced-repetition queue is empty for now."
- A beginner on "HSK 1 — Foundation" now meets 你好, 谢谢, 再见, 我, 你, 是, 好,
  不, 他, 这 as their first new words, instead of the ten most frequent
  particles (的, 了, …). The study queue puts whichever of these a learner has
  not been introduced to yet ahead of the list's frequency order; after that
  the order is as before. Stored word positions, browse order in Words and
  Lists, and review scheduling are unchanged, and no data migration is needed.
- The returning-guest prompt on "Start studying" no longer blocks Study. It
  appears only when words are due for review and the guest account is at least
  24 hours old (previously: any guest created on an earlier calendar day, even
  with nothing due), states the real number due, and offers "Not now, keep
  studying". It shows once per browser session; saving the account from it
  continues into Study. Expect fewer forced sign-ups from this prompt.
- `guest_upgrade_complete` carries a `source` property (`wall`, `banner` or
  `session`) so Umami shows which guest prompt produced the sign-up. The event
  name is unchanged.
- Guests are no longer stuck on the session-complete screen. They get the same
  buttons as signed-in users (Keep practicing, Next round, Back to dashboard),
  with a "Create free account" card above them. Guest status now comes from the
  server, so the buttons no longer flash on load.
- Opt-in daily study reminder email (hosted instance). Off by default; turn
  it on in Settings → Account. It goes out once a day at the time the cron
  line sets, only when cards are due or a streak of 2+ days is running and
  you haven't studied yet today. Every email has a one-click unsubscribe link
  (no login) and `List-Unsubscribe` headers. New `User.dailyReminderEmail`
  column and `scripts/send-daily-reminders.ts` cron job.
- Guests must save their account before importing words or adding many words
  at once. Import and bulk word add return "Save your account first to import
  words", and the list page shows that message with a link to save the
  account. Guests can still add words one at a time.
- Verification emails have a per-address limit on guest upgrade and guest
  checkout (10 an hour, shared by both), and one site-wide cap of 200 a day
  across signup, upgrade, checkout and resend (`VERIFICATION_EMAIL_DAILY_CAP`).
  Once the cap is reached, accounts are still created and saved, but no
  email is sent, and "Resend verification email" asks to try again later.
- Signup, forgot password, reset password and email verification no longer
  put requests without a client address into one shared "unknown" bucket.
  They read `X-Forwarded-For`, then `X-Real-IP`, and otherwise rely on their
  global limits, the same rule as guest start and login. Verification now
  also has a global limit. One `clientAddress()` helper serves all of them.
- Guest pruning counts Reading Mode visits as activity: a guest who only reads
  is no longer deleted after 35 days.
- New list form can no longer be submitted before the language list has
  loaded, which sent an empty language and failed with a generic error.
- A signed-in guest who taps a "try it" button again (on pricing, login or
  signup) now returns to their dashboard instead of being swapped for a new
  guest, which lost the first guest's progress for good. Both guest buttons
  share one flow, so the double-tap guard and timeout apply to both.
- Saving a guest account now says so when the network drops, instead of
  silently re-enabling the button.
- Guest accounts are created with a cheaper password hash (the password is
  already random), so a burst of visitors does not queue on the CPU.
- List creation and list enrollment are rate-limited per account.
- The operator page also requires a verified email address.
- Guest start no longer caps a whole mobile network at five guests an hour:
  the per-address limit is 30 an hour, applies only when the proxy supplies
  the client address, and the site-wide cap still bounds abuse. Previously a
  missing header put every visitor into one shared bucket.
- "Try without signing up" can no longer create two guest accounts from a
  double tap, gives up after 15 seconds with a message instead of spinning,
  and records a `guest_start_click` event so the main entry point is measured.
- The study hint on phones names the swipe directions instead of arrow keys.
- Installable on phones: a web app manifest and home-screen icons mean
  "Add to Home screen" now gives HSK Nest its own icon and a standalone
  window. No service worker and no offline mode — that is a separate decision.
- Homepage hero says what you get (all 11,000 HSK words, a few minutes a
  day, try in ten seconds) instead of describing the interface, and the guest
  prompts no longer talk about an "FSRS memory model".
- Opening Study before choosing a level sent you to a "You've crushed all
  your flashcards!" screen; it now goes to level selection.
- Homepage on phones: feature bullets no longer leave a stray dot when a line
  wraps, phones show one compact demo card instead of two stacked ones, and
  spacing/pricing line are tightened so the sign-up buttons sit higher.
- Security: Next.js 16.4.0 → 16.4.3 (critical advisory), plus patched vite,
  zod and fast-uri. CI's dependency audit is green again, which was blocking
  every Dependabot PR.

- Fixed three places where the app conflated "in your deck" with "you know
  it," or hit its own limits without saying so: (1) Reading Mode's coverage
  badge counted enrolled-but-never-studied words as known, so enrolling a
  curriculum list upfront made every story read as ~100% known / "too easy"
  and broke "Best next read" — now filtered to actually-studied words. (2)
  Hitting the daily new-word cap during a scoped study session showed "You've
  crushed all your flashcards!" (untrue) and offered a "Practice this list"
  button that dead-ended right back into "learn some words first" — now shows
  the real reason with a link to adjust the limit. (3) The list detail page's
  "300 of 300 in your queue" was enrollment count, not learning progress, so
  it hit its max the instant you enrolled and never moved again — now shows
  learned/total, matching the lists index page. (Checked, and *not* a bug:
  multi-list queue mixing already interleaves new cards at the requested
  N:(N-1):…:1 ratio — it just doesn't apply to due reviews, which are
  correctly due-date ordered.)
- Reading Mode's story content now auto-provisions on container boot, closing
  the self-hosting gap noted in v0.3.0 below: the Docker image now ships
  `content/reading/**` and the `src/lib/reading` modules `ingest-story.ts`
  needs, and the entrypoint ingests them idempotently on every boot, the same
  pattern as starter-vocab seeding. `/reading` has a populated library out of
  the box now, no manual step. New `READING_MODE_ENABLED` env var (default
  `true`) skips the ingest for anyone who wants a stripped-down instance —
  see `docs/CONFIGURATION.md`. Karaoke audio stays a separate, optional
  mounted layer as before (`docs/AUDIO.md`) — text/pinyin/dictionary work
  fully without it either way.

## v0.3.1 — 2026-10-09

Launch hardening for the hosted site and self-hosted image:

- Homepage tour is silent, loads only on interaction, and stays below a hero
  that is visible before JavaScript hydration. Existing video visuals are
  preserved without re-encoding.
- Public sitemap and robots use the configured site origin rather than a
  localhost fallback. Public pages have individual canonical URLs; account
  and study pages request no indexing.
- Reading writes reject another user's private language. Mobile navigation
  announces the current page, and practice completion distinguishes practice
  from scheduled reviews.
- Switching mature review cards into SM-2 or Leitner recovers missing progress
  markers from the shared interval (within Leitner's 16-day ceiling), while
  lapse recovery is unchanged. A non-FSRS review clears stale FSRS parameters.
- Login includes a source limiter in addition to existing account/global
  guards. Deployment requires trusted forwarding headers from the proxy.

See `docs/launch/launch-readiness-review.md` for test evidence, release status,
and operational checks that cannot be certified from a source review.

## v0.3.0 — 2026-08-21

**Reading Mode** ships — 17 graded HSK 1–5 stories (markdown-authored,
ingested offline) with karaoke-synced Azure TTS audio, adaptive pinyin, and a
zero-latency tap dictionary (CEDICT-backed, per-token pinyin/HSK level/senses
pre-baked at ingest). Tap a word for its meaning and one-tap add-to-deck;
look it up 3+ times and it nudges you to add it. Reading and the SRS deck
stay linked but strictly separated: reading can promote a word into a deck
or count toward your streak/heatmap, but never fabricates a graded review or
touches `recallRate` — see `docs/ARCHITECTURE.md`'s Reading Mode section.

Follow-up hardening pass on top of the initial ship:
- Fixed a duplicate-card bug: re-tapping a word in a story that was already
  tracked from a seeded list (not one you created) silently created a second
  card on an independent schedule. Deck add now dedupes against every list
  you track in that language, same rule as list enrollment.
- Reading now counts toward streak and the heatmap (time-on-task + session
  completion), closing the gap where finishing a story reported as zero
  activity. Deliberately activity-only — `recallRate` and lifetime review
  counts are untouched, since ungraded exposure isn't retrieval. Also fixed
  a pre-existing inconsistency where the dashboard's streak flame and its
  heatmap grid could silently disagree (two separate, differently-scoped
  queries); both now read one shared helper.
- Comprehensible-input matching: a coverage badge per story ("you know 82%
  of its words") and a "best next read" recommendation, closest to a 90–98%
  known-vocabulary comprehension band — using a per-story lemma index that
  existed since the first ship but had no reader.
- Post-read batch add: finishing a story now offers "you looked up N words —
  add them all?" in one request, instead of one add per word against a
  30/hour cap. Also fixed two quirks in deck-add: words always landed at
  list position 0 (now increasing), and the "From Reading" list had no
  queue priority (now ranked in after your other studying lists instead of
  being silently treated as unranked).
- Fixed Sentence mode's queue filter (`?sentences=1`) 500ing on SQLite: the
  encounter-sentence branch used Postgres-only array JSON-path syntax, which
  Prisma rejects against SQLite/MySQL. Only reachable once a card carries an
  `encounterSentence` (i.e. once Reading Mode is in use), which is exactly
  why CI caught it here — no dedicated test had exercised that filter shape
  before. Regression test added directly against SQLite.
- Self-hosting note: Reading Mode's story content isn't auto-provisioned by
  the Docker entrypoint yet (see `docs/DEPLOYMENT.md`) — `/reading` shows an
  empty library out of the box until you run the ingest step. Every other
  feature is unaffected; this is flagged as a known gap, not silently left
  broken.

## v0.2.5 — 2026-08-16

**Word Ninja** ships — a fast-paced slice-practice mode: falling word tiles
(any language, not Chinese-specific), swipe to slice the one matching the
prompt gloss. Endless run with adaptive difficulty (auto-tunes toward ~85%
accuracy, no fixed wave count), points score with a combo multiplier,
confusable (not just frequency-matched) distractors, real pronunciation
audio and pinyin on the corrective-feedback banner. **Practice-only** —
writes `ReviewLog` rows tagged `source: "ninja"` for future FSRS parameter
fitting, and is deliberately excluded from streak/lifetime stats; it never
touches a card's real schedule.

Shipped on by default — no flag, no build-time var to configure. Word Ninja
just shows up in "More ways to practice" once you've learned a couple words,
same as every other practice mode.

Go-live QA pass:
- Practice-mode review traffic now has its own rate-limit bucket, separate
  from real SRS reviews — a long Ninja session could previously exhaust the
  shared budget and cause a genuine flashcard grade to be silently dropped.
- Both of Ninja's animation loops now stop once a run ends, instead of
  polling at 60fps against a static game-over screen indefinitely.
- Removed ~5MB of unreferenced image assets and four unreachable sound
  files that shipped but were never loaded by any code path.
- Added engine-level test coverage (life loss on a wrong slice and on a
  missed tile, grading always targets the prompt word) and e2e coverage for
  the route.
- Failed queue loads in Ninja now show a retry prompt instead of the
  "empty deck" message.

Known gaps, unchanged from the original build: motion-heavy by design, no
reduced-motion variant; pointer/touch only, no keyboard-accessible play
path. Listen & Slice (tone-confusion waves) was built, playtested, and
removed — unfun, too hard, no clear learning benefit. Sweep (multi-target)
mode is descoped — not building it.

## v0.2.4 — 2026-08-14

Self-host first-run and recovery polish, ahead of the r/selfhosted launch.
No schema or scheduler changes.

**Self-host UX / recovery:**
- ✅ Stale session cookies (after a container recreation changed the
  auto-generated `NEXTAUTH_SECRET`) are now detected and cleared instead of
  spamming `JWT_SESSION_ERROR` with no recovery path. If the data volume was
  reset, the visitor is sent to `/signup` rather than a dead-end `/login`.
  See `src/proxy.ts` (renamed from `middleware.ts` for the Next.js 16 Proxy
  convention).
- ✅ The "registration closed" page now links to password recovery — an owner
  who forgot their password had no path forward from there.
- ✅ Self-hosted signup notes that no verification email is sent (the address
  is just a login handle), and forgot-password points at `docker logs` for the
  reset link when no `RESEND_API_KEY` is configured.
- ✅ Removed the hardcoded fallback `NEXTAUTH_SECRET` in
  `docker-entrypoint.sh` — a fixed secret in a public repo is a known-value
  session-signing key. Now fails loudly if no secure random source exists, and
  `chmod 600`s the persisted secret file.

**Import / bring-your-own-vocabulary:**
- ✅ `docs/IMPORT.md` — full CSV/TSV format spec, limits, Anki export path,
  a copy-paste prompt for generating decks with an LLM, and how to add a new
  language. Its examples are covered by contract tests in
  `src/lib/__tests__/import.test.ts`, so the docs can't silently drift.
- ✅ Fixed: a UTF-8 BOM (emitted by Excel "CSV UTF-8" and Google Sheets) was
  not stripped on import, silently corrupting the first term of the file.

**Release process:**
- ✅ `docker-publish.yml` now also publishes `:edge` on pushes to `main`, so
  fixes reach testers without minting a version tag. `:latest` is only moved
  by an actual `v*.*.*` tag.

## v0.2.3

**Security / self-host:**
- ✅ Self-hosted instances now close registration after the first account signs
  up (it claims the instance) — previously signup and guest mode were fully
  open, so any network-reachable container handed out free, permanent
  full-access accounts to anyone. Guest mode ("Just looking? Try it as a
  guest") is now hosted-only. `ALLOW_REGISTRATION=true` reopens both. See
  `src/lib/registration.ts` and `docs/CONFIGURATION.md`.

### Known limitation (not fixed, documented, not blocking)

- **着 TTS mispronunciation** — spoken as "zháo" instead of "zhe" (aspect particle). Checked edge-tts's source this release: it escapes all input text before wrapping in SSML, so there's no way to inject a `<phoneme>` override through the public API. A real fix needs either reverse-engineering the library's private internals or hand-rolling Azure's WebSocket protocol — deferred as genuinely non-trivial, not a quick patch.

---

## v0.2.2 — 2026-08-13

MVP polish batch: Docker/self-host fixes, UI cleanup, data-quality pass across the full HSK vocabulary + sentences (2 rounds of external cross-check + 4 real production user reports), and B8 production audio verification.

**Docker / self-host:**
- ✅ **B1.** `docker-entrypoint.sh` generates + persists `NEXTAUTH_SECRET` if unset (survives restarts); defaults `AUTO_SEED=true`. `docker run` now boots working out of the box — previously hit `NO_SECRET` → `CLIENT_FETCH_ERROR`. Added `docker run` quick-start docs to README.
- ✅ **B2.** Self-hosters redirect `/` → `/login` (or `/signup` if zero users exist — fresh instance starts at signup, not login). No longer shows the marketing landing page.
- ✅ Email verification nudge banner hidden on self-hosted instances (users typically haven't configured Resend, so the "verify" link is unreachable; nagging them is confusing, not helpful).
- ✅ Verified end-to-end: full `docker build` + local run, confirmed boot succeeds; zero-user instance correctly routes to `/signup`.

**UI / UX:**
- ✅ **B4.** Expanded `POS_LABELS` to all 36 ICTCLAS codes (was leaking raw codes like "g"/"f"/"b" — confirmed by a real user report on 后). Removed `CookieBanner.tsx` entirely (Umami is cookieless, no functional consent gate existed).
- ✅ **B5.** Font-switch setting now calls `router.refresh()` after saving; `--font-serif` defined with a real CJK-capable font stack.
- ✅ **B6.** Billing section moved to the top of the Account tab.
- ✅ **C1.** Speaker (pronunciation) buttons added to list-view word tables.
- ✅ **C2.** `public/llms.txt` added for AI/answer-engine discoverability.

**Backend:**
- ✅ **B7.** Upgrade-confirmation email sent on successful Stripe checkout.
- ✅ **B3.** Sentence-to-word linkage fix — `sentenceBuild.ts` drops weak single-character links that are substrings of a longer co-present term, preventing common characters (like 中) from being linked only to unrelated/rare-sense sentences. Confirmed by a real production user report.
- ✅ **B8.** Verified production audio config: `https://hsknest.com/audio/zh/w/<hash>.mp3` for 是 returns `200 OK` with correct content-length. The pre-generated clip is being served correctly — whatever caused the reported browser-TTS fallback was a one-off client-side condition (autoplay policy, network blip), not a server misconfiguration.

**Data quality (HSK vocabulary + sentences):**
- ✅ Fixed 8 empty translations at HSK5–7 (效仿, 无可厚非, 纯朴, 抑扬顿挫, 得意扬扬, 做证, 下功夫, 纪录).
- ✅ Reordered primary sense for 14 words where an archaic/rare meaning was shown first instead of the common modern one (老, 卡, 故事, 封, 咸, 轿车, 钟, 大方, 生意, 等, 告诉, 药, 考, 后, 被) — several confirmed by real user reports (后, 被) or CC-CEDICT cross-reference.
- ✅ Fixed 2 mistranslated example sentences (果断 → was mapped to "procrastinate"; 熄火 → literal "put out fire" instead of common "turn off the engine").
- ✅ Full review of German (310 entries) and Chinese-themed starter lists (76 entries) — both came back clean.
- ✅ New tooling: `check-hsk-data-quality.ts`, `check-primary-sense-order.ts`, `check-sentence-quality.ts`, `export-for-gemini-review.ts`, `export-more-for-gemini.ts`, `export-hsk-data.ts` — reusable for future data audits.
- ✅ Checked production `/mb-admin` feedback via SSH: 4 real user word reports found, 3 root-caused and fixed in code this release (中, 后, 被), 1 documented as a known limitation (着). All 4 marked closed.

**Tracking:**
- ✅ `RELEASES.md` created — replaces the README's inline roadmap section as the source of truth for what's shipping and what's under consideration.

**Verification:** `npm test` 335/335, `tsc --noEmit` clean, `npm run lint` 0 errors, `npm run build` clean, `npm run test:e2e` 26/26 (after signup/verify-banner fixes), full `docker build` + fresh zero-user instance boot verified end-to-end.

---

## v0.2 — 2026-07-??

- Deeper sentence coverage from Tatoeba corpus (22%→X% HSK5, 6%→X% HSK7-9)
- Triage Mode anti-churn recovery sessions
- The Efficiency Receipt (post-session FSRS retention predictions)
- Descending Retrievability Sorting (easiest-first during catch-up)
- Advanced Stability Dashboards (memory half-life visualization)

---

## v0.1 MVP — Shipped

Multi-language schema · FSRS scheduling · gesture-first study deck · daily caps + session sizing · algorithm tuning · word-strength browser · focus dashboard + 7-day forecast · CSV import · user-created lists & words · Light/Dark/System theme + focus mode · study-scope filtering · graded HSK lists · progress reset · on-device pronunciation · rate limits + security hardening · in-app feedback · Docker + compose self-host · quiz/matching practice modes · card text sizing · E2E tests · guest mode with upgrade · CC-CEDICT entry assist · session summary · email auth + password reset · full HSK 1–9 decks · 3,000 Tatoeba sentences · sentence-practice mode · new-word preview · HSK-level onboarding · Stripe billing (self-host bypass) · Umami analytics · error tracking · list priority queue · lifetime stats · hybrid TTS (Azure neural + Web Speech) · keyboard shortcuts · smart hotkey nudges · engagement-decline emails · post-cancellation survey.

---

## Someday / Under Consideration

These are flexible ideas with zero commitment. No timeline, no scope. Listed here so they're not forgotten.

- **Graded reading / story mode** — Read a passage, hover any word for gloss + reading, tap to add to study deck. Reuses sentence + audio infra.
- **Grammar lessons** — Structure explanations per HSK level, sitting alongside vocabulary (not replacing it).
- **"Skip this word" suppression** — Mark a word "don't want to learn this" without marking it known. Behaves like a strong interval bump; state stays distinct from mastered. Lives next to the existing flag icon.
- **Advanced deck statistics** — Per-word progress analytics, forgetting curves, optimal review timing predictions.
- **Mobile app** — React Native or similar cross-platform wrapper around the API (longer-term).
- **Scheduling research** — retention studies on real review-log data, Leitner+FSRS hybrids, SM-2/FSRS comparison. (FSRS itself already ships as the default algorithm; this is deeper tuning research on top of it.)
- **Word-slicing practice mode** — a fruit-ninja-style arcade round: swipe to slice the correct translation/character out of a set of falling words. Reuses the gesture-first deck and the existing pressure-free practice-mode pattern (never touches the review schedule).
- **Community decks & sharing** — Export + import user-created lists; community library of curated decks.
- **Anki bridge** — Import .apkg decks, export to .apkg format for Anki desktop.
- **Prisma 7 migration** — closed as unmergeable PRs #16/#13 (2026-08-13): `prisma generate` fails with `P1012` (schema `url` no longer supported) and a client/CLI version mismatch when taken separately — they're one migration, not two independent bumps. Also requires: `prisma.config.ts` + explicit driver adapter, converting the repo to ESM (`"type": "module"` — touches ~20 `tsx` scripts and the Docker entrypoint), a mandatory generator `output` path (moves the client out of `node_modules`, breaking the Dockerfile's `COPY node_modules` + `npm prune` step), rewriting 4 test files that use the removed `datasources` constructor option, and updating 3 route handlers using the relocated `Prisma.PrismaClientKnownRequestError`. Schema-adjacent (recall-change-control Class 1) against 22 live migrations — do deliberately, not as a routine bump.
- **TypeScript 7 / ESLint 10** — closed as unmergeable PRs #14/#17 (2026-08-13), both blocked upstream, not by our code. TS 7: `typescript-eslint` refuses to load (`typescript-eslint does not support TS 7.0` — peer range caps at `<6.1.0`, tracked at typescript-eslint#10940; TS 7 shipped without a stable programmatic API, expected in 7.1). ESLint 10: `eslint-plugin-react` (transitive via `eslint-config-next`) crashes loading `react/display-name` (`contextOrFilename.getFilename is not a function`) — revisit once `eslint-config-next` ships ESLint-10-ready plugin deps. Interim option if TS urgency arises: TS 6.0 is inside the supported peer range.
