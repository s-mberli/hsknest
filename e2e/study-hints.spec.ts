import { expect, test, type Page } from "playwright/test";
import { hash } from "bcryptjs";
import { randomUUID } from "node:crypto";

import { prisma } from "../src/lib/prisma";

/**
 * Study screen chrome: gesture hints show only while the gestures are new
 * (first ten cards in this browser), there is no idle dot above the card, and
 * the grade pill appears only after a grade. Uses a throwaway @test.local
 * account with five due cards.
 */

async function dueLearner(page: Page, hintsSeen?: number) {
  const email = `hints-${randomUUID()}@test.local`;
  const language = await prisma.language.findFirstOrThrow({ where: { code: "zh" } });
  const user = await prisma.user.create({
    data: { email, passwordHash: await hash("hints-test-password", 12), targetLanguageId: language.id },
  });
  const words = await prisma.word.findMany({ where: { wordList: { languageId: language.id } }, take: 5 });
  await prisma.userProgress.createMany({
    data: words.map((w) => ({ userId: user.id, wordId: w.id, state: "REVIEW", dueAt: new Date(Date.now() - 3_600_000) })),
  });
  await page.addInitScript((seen) => {
    localStorage.setItem("hsknest-intro-seen", "true");
    if (seen !== undefined) localStorage.setItem("hsknest-study-hints", String(seen));
  }, hintsSeen);
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("hints-test-password");
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL("**/dashboard", { timeout: 30_000 });
  const accept = page.getByRole("button", { name: /accept all/i });
  if (await accept.isVisible().catch(() => false)) await accept.click();
}

test.describe("Study screen hints", () => {
  test("a new learner sees the prompts and the legend; nothing sits above the card when idle", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await dueLearner(page);
    await page.goto("/study?limit=3");
    await expect(page.getByText("Say it first")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/Tap to reveal, then swipe/)).toBeVisible();
    await expect(page.getByTestId("grade-island")).toBeEmpty();

    await page.keyboard.press("Space");
    await expect(page.getByText("What does it mean?")).toBeVisible();
    await page.keyboard.press("Space");
    // Meaning is showing: the old "Grade yourself" line is gone, the legend remains.
    await expect(page.getByText(/Grade yourself/)).toHaveCount(0);
    await expect(page.getByText(/Tap to reveal, then swipe/)).toBeVisible();

    await page.keyboard.press("ArrowRight");
    await expect(page.getByTestId("grade-island")).toContainText("Good");
    await expect(page.getByTestId("grade-island")).toBeEmpty({ timeout: 5_000 });
  });

  test("after ten cards the legend is gone but the recall prompt stays", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await dueLearner(page, 10);
    await page.goto("/study?limit=3");
    await expect(page.getByText("Say it first")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/Tap to reveal, then swipe/)).toHaveCount(0);
    await expect(page.getByTestId("grade-island")).toBeEmpty();
  });
});
