import { expect, test } from "playwright/test";

/**
 * Campaign link: a visitor types hsknest.com/quiz, starts as a
 * guest, and the account carries that first touch; they get the normal
 * HSK 1 first-run words like everyone else.
 * Also guards the phone bottom nav: fixed to the viewport, content clear of it.
 * Creates one guest account on the server under test.
 */
test.describe("Campaign link and first-touch attribution", () => {
  test("/quiz → guest → first touch stored, normal starter words", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/quiz");
    await expect(page).toHaveURL(/utm_source=youtube&utm_campaign=quiz/);
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem("hsknest-ft-source")))
      .toBe("youtube");

    await page.getByRole("button", { name: "Try without signing up" }).first().click();
    await page.waitForURL(/\/(dashboard|onboarding)/);
    await page.goto("/onboarding");
    const start = page.getByRole("button", { name: /Start studying/ });
    if (await start.count()) {
      await start.click();
      await page.waitForURL((u) => !u.pathname.startsWith("/onboarding"));
    }

    const res = await page.request.get("/api/study/queue?limit=10");
    expect(res.ok()).toBe(true);
    const { cards } = (await res.json()) as { cards: { term: string }[] };
    expect(cards.map((c) => c.term)).toEqual(["你好", "谢谢", "再见", "我", "你", "是", "好", "不", "他", "这"]);

    // The session-complete preview names the same next words, read-only.
    const preview = await page.request.get("/api/study/queue?preview=new");
    const { words } = (await preview.json()) as { words: { term: string }[] };
    expect(words.map((w) => w.term)).toEqual(["你好", "谢谢", "再见", "我", "你"]);
  });

  test("session complete previews the next new words", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/quiz");
    await page.getByRole("button", { name: "Try without signing up" }).first().click();
    await page.waitForURL(/\/(dashboard|onboarding)/);
    await page.goto("/onboarding");
    const start = page.getByRole("button", { name: /Start studying/ });
    if (await start.count()) {
      await start.click();
      await page.waitForURL((u) => !u.pathname.startsWith("/onboarding"));
    }
    await page.goto("/study?limit=3");
    await expect(page.getByText(/tap to reveal/i)).toBeVisible({ timeout: 15_000 });
    // Same keyboard loop as the journey suite: reveal, then grade/continue.
    for (let i = 0; i < 8; i++) {
      if (await page.getByText("Session complete").isVisible()) break;
      await page.keyboard.press("Space");
      await page.waitForTimeout(150);
      await page.keyboard.press("Space");
      await page.waitForTimeout(150);
      await page.keyboard.press("ArrowRight");
      await page.waitForTimeout(700);
    }
    await expect(page.getByText("Session complete")).toBeVisible({ timeout: 10_000 });
    // 你好 谢谢 再见 were introduced; the next five follow the starter order.
    const next = page.getByTestId("next-new-words");
    await expect(next).toBeVisible();
    await expect(next).toContainText("我");
    await expect(next).not.toContainText("你好");
    await page.screenshot({ path: test.info().outputPath("session-complete.png") });
  });

  test("numbered campaign links keep the number", async ({ request }) => {
    const res = await request.get("/quiz?v=2", { maxRedirects: 0 });
    expect(res.status()).toBe(307);
    expect(res.headers().location).toContain("utm_source=youtube&utm_campaign=quiz2");
    const bad = await request.get("/quiz?v=abc", { maxRedirects: 0 });
    expect(bad.headers().location).toContain("utm_campaign=quiz");
    expect(bad.headers().location).not.toContain("quizabc");
  });

  test("bottom nav stays pinned and never covers the last row", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto("/");
    await page.getByRole("button", { name: "Try without signing up" }).first().click();
    await page.waitForURL(/\/(dashboard|onboarding)/);
    await page.goto("/onboarding");
    const start = page.getByRole("button", { name: /Start studying/ });
    if (await start.count()) {
      await start.click();
      await page.waitForURL((u) => !u.pathname.startsWith("/onboarding"));
    }
    await page.goto("/lists");
    const nav = page.locator("nav.fixed");
    await expect(nav).toBeVisible();
    const before = await nav.boundingBox();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    // The page must actually have scrolled, or the check below proves nothing.
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(200);
    const after = await nav.boundingBox();
    expect(after?.y).toBe(before?.y);
    expect(Math.round((after?.y ?? 0) + (after?.height ?? 0))).toBe(664);
    // The spacer is at least as tall as the bar, so the last content row ends above it.
    const spacer = await page.getByTestId("bottom-nav-spacer").boundingBox();
    expect(spacer!.height).toBeGreaterThanOrEqual(after!.height);

    // Larger text makes the bar taller; the spacer must follow.
    await page.addStyleTag({ content: "nav.fixed a { font-size: 22px !important; padding: 16px 0 !important; }" });
    await expect
      .poll(async () => (await page.getByTestId("bottom-nav-spacer").boundingBox())!.height)
      .toBeGreaterThanOrEqual((await nav.boundingBox())!.height);
  });
});
