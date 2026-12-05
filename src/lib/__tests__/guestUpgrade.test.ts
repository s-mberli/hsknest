/**
 * Guest → account commit against a real SQLite DB: compare-and-swap,
 * token in the same transaction, and old-session revocation.
 */
import { execSync } from "node:child_process";
import { existsSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";

import { commitGuestUpgrade, UpgradeConflict } from "@/lib/guestUpgrade";

const DB = path.join(process.cwd(), "prisma", "test-integration-guest-upgrade.db");
let db: PrismaClient;

function clean() {
  for (const s of ["", "-journal", "-wal", "-shm"]) if (existsSync(DB + s)) unlinkSync(DB + s);
}

beforeAll(() => {
  clean();
  writeFileSync(DB, "");
  execSync("npx prisma db push --skip-generate --accept-data-loss", {
    env: { ...process.env, DATABASE_URL: `file:${DB}` },
    stdio: "pipe",
  });
  db = new PrismaClient({ datasources: { db: { url: `file:${DB}` } } });
}, 60_000);

afterAll(async () => {
  await db?.$disconnect();
  clean();
});

beforeEach(async () => {
  await db.verificationToken.deleteMany();
  await db.user.deleteMany();
});

async function guest() {
  return db.user.create({
    data: { email: "guest-abc@guest.local", passwordHash: "x", passwordChangedAt: new Date(Date.UTC(2026, 0, 1)) },
  });
}

describe("commitGuestUpgrade", () => {
  it("upgrades, creates the token and revokes sessions issued before now", async () => {
    const g = await guest();
    const now = new Date(Date.UTC(2026, 11, 2, 12));
    await commitGuestUpgrade(db, {
      userId: g.id,
      guestEmail: g.email,
      email: "learner@example.com",
      passwordHash: "hash",
      tokenHash: "tok1",
      extra: { name: "Lea" },
      now,
    });
    const u = await db.user.findUniqueOrThrow({ where: { id: g.id } });
    expect(u.email).toBe("learner@example.com");
    expect(u.name).toBe("Lea");
    expect(u.passwordChangedAt.getTime()).toBe(now.getTime());
    const token = await db.verificationToken.findFirstOrThrow({ where: { token: "tok1" } });
    expect(token.email).toBe("learner@example.com");
  });

  it("a second upgrade of the same guest conflicts and cannot re-point the first token", async () => {
    const g = await guest();
    await commitGuestUpgrade(db, { userId: g.id, guestEmail: g.email, email: "first@example.com", passwordHash: "h1", tokenHash: "tok-first" });
    await expect(
      commitGuestUpgrade(db, { userId: g.id, guestEmail: g.email, email: "admin@example.com", passwordHash: "h2", tokenHash: "tok-second" })
    ).rejects.toBeInstanceOf(UpgradeConflict);
    const u = await db.user.findUniqueOrThrow({ where: { id: g.id } });
    expect(u.email).toBe("first@example.com");
    expect(u.passwordHash).toBe("h1");
    expect((await db.verificationToken.findFirstOrThrow({ where: { token: "tok-first" } })).email).toBe("first@example.com");
    expect(await db.verificationToken.count({ where: { token: "tok-second" } })).toBe(0);
  });

  it("concurrent upgrades: exactly one wins", async () => {
    const g = await guest();
    const results = await Promise.allSettled([
      commitGuestUpgrade(db, { userId: g.id, guestEmail: g.email, email: "a@example.com", passwordHash: "ha", tokenHash: "ta" }),
      commitGuestUpgrade(db, { userId: g.id, guestEmail: g.email, email: "b@example.com", passwordHash: "hb", tokenHash: "tb" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const u = await db.user.findUniqueOrThrow({ where: { id: g.id } });
    const tokens = await db.verificationToken.findMany();
    expect(tokens).toHaveLength(1);
    expect(tokens[0].email).toBe(u.email);
  });

  it("rolls the identity back if the token cannot be created", async () => {
    const g = await guest();
    await db.user.create({ data: { email: "someone@example.com", passwordHash: "x" } });
    await db.verificationToken.create({ data: { email: "someone@example.com", token: "dup", expires: new Date() } });
    await expect(
      commitGuestUpgrade(db, { userId: g.id, guestEmail: g.email, email: "learner@example.com", passwordHash: "h", tokenHash: "dup" })
    ).rejects.toBeTruthy();
    expect((await db.user.findUniqueOrThrow({ where: { id: g.id } })).email).toBe(g.email);
  });
});
