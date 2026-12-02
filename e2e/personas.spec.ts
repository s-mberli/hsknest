import { expect, test, type Browser, type BrowserContext, type Page } from "playwright/test";
import { randomBytes } from "crypto";

import { prisma } from "../src/lib/prisma";

/**
 * Release check by persona: the people who actually arrive, each in a fresh
 * browser context with their own device size. Creates accounts on the server
 * under test (guests and @test.local users) and only ever edits rows it
 * created itself. Needs seeded languages/words and ingested Reading stories
 * (the Docker entrypoint does both; locally: `prisma db seed` and
 * `tsx scripts/ingest-story.ts --all --force`).
 */

const PASSWORD = "persona-test-password";

async function newContext(browser: Browser, size: { width: number; height: number }) {
  return browser.newContext({
    baseURL: test.info().project.use.baseURL,
    viewport: size,
  });
}

async function dismissBanners(page: Page) {
  for (const name of [/accept all/i, /^got it$/i]) {
    const button = page.getByRole("button", { name });
    try {
      await button.waitFor({ state: "visible", timeout: 2_000 });
      await button.click();
    } catch {
      // Not shown.
    }
  }
}

/** Landing → "Try without signing up" → onboarding confirmed → past it. */
async function startAsGuest(page: Page, entry = "/") {
  await page.goto(entry);
  await page.getByRole("button", { name: "Try without signing up" }).first().click();
  await page.waitForURL(/\/(dashboard|onboarding)/, { timeout: 30_000 });
  await page.goto("/onboarding");
  const start = page.getByRole("button", { name: /Start studying/ });
  if (await start.count()) {
    await start.click();
    await page.waitForURL((u) => !u.pathname.startsWith("/onboarding"), { timeout: 30_000 });
  }
}

async function sessionEmail(page: Page): Promise<string> {
  const res = await page.request.get("/api/auth/session");
  const body = (await res.json()) as { user?: { email?: string } };
  expect(body.user?.email).toBeTruthy();
  return body.user!.email!;
}

async function finishSession(page: Page, cards = 3) {
  await page.goto(`/study?limit=${cards}`);
  await expect(page.getByText(/tap to reveal/i)).toBeVisible({ timeout: 20_000 });
  for (let i = 0; i < cards * 3; i++) {
    if (await page.getByText("Session complete").isVisible()) break;
    await page.keyboard.press("Space");
    await page.waitForTimeout(150);
    await page.keyboard.press("Space");
    await page.waitForTimeout(150);
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(700);
  }
  await expect(page.getByText("Session complete")).toBeVisible({ timeout: 10_000 });
}

test.describe("Release personas", () => {
  test("phone visitor from a campaign link: /quiz → guest → first session → next words", async ({ browser }) => {
    const ctx = await newContext(browser, { width: 390, height: 844 });
    const page = await ctx.newPage();
    await startAsGuest(page, "/quiz?v=3");
    const email = await sessionEmail(page);
    const row = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect([row.acquisitionSource, row.acquisitionCampaign]).toEqual(["youtube", "quiz3"]);

    await finishSession(page);
    await expect(page.getByTestId("next-new-words")).toBeVisible();
    await expect(page.getByRole("button", { name: "Keep practicing" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Back to dashboard" })).toBeVisible();
    await ctx.close();
  });

  test("desktop visitor with no campaign: unattributed, normal dashboard", async ({ browser }) => {
    const ctx = await newContext(browser, { width: 1440, height: 900 });
    const page = await ctx.newPage();
    await startAsGuest(page, "/");
    const row = await prisma.user.findUniqueOrThrow({ where: { email: await sessionEmail(page) } });
    expect([row.acquisitionSource, row.acquisitionCampaign]).toEqual([null, null]);
    await page.goto("/dashboard");
    await dismissBanners(page);
    await expect(page.locator("nav.fixed")).toBeVisible();
    await ctx.close();
  });

  test("tablet signup from a campaign link: account keeps the first touch, no guest banner", async ({ browser }) => {
    const ctx = await newContext(browser, { width: 820, height: 1180 });
    const page = await ctx.newPage();
    const email = `persona-signup-${randomBytes(4).toString("hex")}@test.local`;
    await page.goto("/quiz?v=7");
    // The first touch is written once the landing page has loaded in the browser.
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem("hsknest-ft-source")))
      .toBe("youtube");
    await page.goto("/signup");
    await page.locator("#email").fill(email);
    await page.locator("#password").fill(PASSWORD);
    await page.getByRole("button", { name: "Create account" }).click();
    await page.waitForURL(/\/(login|dashboard|onboarding)/, { timeout: 30_000 });
    const row = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect([row.acquisitionSource, row.acquisitionCampaign]).toEqual(["youtube", "quiz7"]);
    expect(row.email.endsWith("@guest.local")).toBe(false);
    await ctx.close();
  });

  test("learner whose trial ended: study is locked, Reading stays open and names the gap", async ({ browser }) => {
    const ctx = await newContext(browser, { width: 390, height: 844 });
    const page = await ctx.newPage();
    await startAsGuest(page, "/");
    const email = await sessionEmail(page);
    // Only the account this test just created is touched.
    await prisma.user.update({
      where: { email },
      data: { subscriptionStatus: "trialing", trialEndsAt: new Date(Date.now() - 86_400_000) },
    });

    // Study: the page sends them to the dashboard, the queue API says 402.
    await page.goto("/study");
    await page.waitForURL("**/dashboard", { timeout: 20_000 });
    expect((await page.request.get("/api/study/queue?limit=5")).status()).toBe(402);

    // Reading: still open, including adding a word to the deck.
    await page.goto("/reading");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const lang = await prisma.language.findFirstOrThrow({ where: { code: "zh" } });
    const added = await page.request.post("/api/reading/deck", {
      data: { lemma: "咖啡", languageId: lang.id },
    });
    expect(added.status()).toBe(200);
    const body = (await added.json()) as { ok: boolean; locked: { waiting: number } | null };
    expect(body.ok).toBe(true);
    expect(body.locked?.waiting).toBeGreaterThan(0);
    await ctx.close();
  });

  test("learner saving a guest with an email that already has an account is told the progress stays behind", async ({ browser }) => {
    const owner = await newContext(browser, { width: 1280, height: 800 });
    const ownerPage = await owner.newPage();
    const taken = `persona-taken-${randomBytes(4).toString("hex")}@test.local`;
    await ownerPage.goto("/signup");
    await ownerPage.locator("#email").fill(taken);
    await ownerPage.locator("#password").fill(PASSWORD);
    await ownerPage.getByRole("button", { name: "Create account" }).click();
    await expect.poll(() => prisma.user.count({ where: { email: taken } })).toBe(1);
    await owner.close();

    const ctx = await newContext(browser, { width: 390, height: 844 });
    const page = await ctx.newPage();
    await startAsGuest(page, "/");
    const res = await page.request.post("/api/account/upgrade", { data: { email: taken, password: PASSWORD } });
    expect(res.status()).toBe(409);
    expect(((await res.json()) as { error: string }).error).toMatch(/different email|won't bring it over/i);
    await ctx.close();
  });

  test("two tabs starting at once create exactly one guest", async ({ browser }) => {
    const ctx = await newContext(browser, { width: 1280, height: 800 });
    const [a, b] = [await ctx.newPage(), await ctx.newPage()];
    await Promise.all([a.goto("/"), b.goto("/")]);
    // Click only once both tabs are interactive; a click on server-rendered,
    // not yet hydrated markup does nothing.
    await Promise.all([a.waitForLoadState("networkidle"), b.waitForLoadState("networkidle")]);
    await a.waitForTimeout(1_500);
    const before = await prisma.user.count({ where: { email: { endsWith: "@guest.local" } } });
    await Promise.all([
      a.getByRole("button", { name: "Try without signing up" }).first().click(),
      b.getByRole("button", { name: "Try without signing up" }).first().click(),
    ]);
    await Promise.all([
      a.waitForURL(/\/(dashboard|onboarding)/, { timeout: 30_000 }),
      b.waitForURL(/\/(dashboard|onboarding)/, { timeout: 30_000 }),
    ]);
    const after = await prisma.user.count({ where: { email: { endsWith: "@guest.local" } } });
    expect(after - before).toBe(1);
    expect(await sessionEmail(a)).toBe(await sessionEmail(b));
    await ctx.close();
  });

  test("a guest cookie copied before the account is saved stops working afterwards", async ({ browser }) => {
    const ctx = await newContext(browser, { width: 390, height: 844 });
    const page = await ctx.newPage();
    await startAsGuest(page, "/");
    const stolen: Awaited<ReturnType<BrowserContext["cookies"]>> = await ctx.cookies();
    // Session tokens carry second-granularity issue times; wait past the
    // second the guest signed in so the revocation is observable.
    await page.waitForTimeout(1_500);

    const email = `persona-save-${randomBytes(4).toString("hex")}@test.local`;
    const up = await page.request.post("/api/account/upgrade", { data: { email, password: PASSWORD } });
    expect(up.status()).toBe(200);

    const thief = await newContext(browser, { width: 1280, height: 800 });
    await thief.addCookies(stolen);
    expect((await thief.request.get("/api/dashboard")).status()).toBe(401);
    await thief.close();

    // The owner signs in again with the new credentials and is fine.
    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL("**/dashboard", { timeout: 30_000 });
    await ctx.close();
  });
});
