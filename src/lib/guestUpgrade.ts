import type { PrismaClient } from "@prisma/client";

/**
 * The one way a guest becomes a real account (free upgrade and guest
 * checkout share it).
 *
 * - Compare-and-swap on the guest's current email: of two concurrent
 *   upgrades only the first changes the row; the other gets UpgradeConflict.
 *   Without this, the second write re-pointed the first request's
 *   verification token (email FK, ON UPDATE CASCADE) at a different address.
 * - The verification token is created in the same transaction, so a failure
 *   can never leave an upgraded account without its token.
 * - passwordChangedAt = now revokes every session issued before the upgrade
 *   (src/lib/session.ts), e.g. a guest cookie copied on a shared device. The
 *   client signs in again with the new credentials right after.
 */
export class UpgradeConflict extends Error {
  constructor() {
    super("This guest account was already upgraded.");
  }
}

export interface GuestUpgrade {
  userId: string;
  guestEmail: string;
  email: string;
  passwordHash: string;
  tokenHash: string;
  /** Extra columns to set on the user (name, consent, Stripe customer). */
  extra?: Record<string, unknown>;
  now?: Date;
}

export async function commitGuestUpgrade(
  db: Pick<PrismaClient, "$transaction">,
  u: GuestUpgrade
): Promise<void> {
  const now = u.now ?? new Date();
  await db.$transaction(async (tx) => {
    const { count } = await tx.user.updateMany({
      where: { id: u.userId, email: u.guestEmail },
      data: {
        ...u.extra,
        email: u.email,
        passwordHash: u.passwordHash,
        passwordChangedAt: now,
      },
    });
    if (count !== 1) throw new UpgradeConflict();
    await tx.verificationToken.create({
      data: {
        email: u.email,
        token: u.tokenHash,
        expires: new Date(now.getTime() + 24 * 60 * 60 * 1000), // 24h
      },
    });
  });
}
