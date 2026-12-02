import { z } from "zod";

/**
 * First-touch acquisition attribution.
 *
 * `UTMTracker` keeps two kinds of campaign values in local storage:
 *
 * - last touch (`hsknest-utm-*`): overwritten on every tagged visit and
 *   attached to Umami funnel events, exactly as before;
 * - first touch (`hsknest-ft-*`): written once, never overwritten.
 *
 * When a guest or account is created, the client sends the first-touch pair
 * and the server stores it on the User row. That is the only way to ask
 * "which campaign brought learners who studied again a week later": Umami is
 * cookieless and cannot link one visitor across days, while ReviewLog can.
 *
 * Values are campaign labels such as `newsletter` / `spring`, never free text.
 * Anything else is dropped rather than stored.
 */

export const FIRST_TOUCH_SOURCE_KEY = "hsknest-ft-source";
export const FIRST_TOUCH_CAMPAIGN_KEY = "hsknest-ft-campaign";

const label = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9._-]{0,63}$/);

export interface Attribution {
  acquisitionSource: string | null;
  acquisitionCampaign: string | null;
}

/** Keep a value only if it is a short campaign label. */
export function cleanLabel(value: unknown): string | null {
  const parsed = label.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Server side: turn an untrusted `{ source, campaign }` into User fields. */
export function attributionFromBody(body: unknown): Attribution {
  const obj = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const acquisitionSource = cleanLabel(obj.source);
  return {
    acquisitionSource,
    // A campaign without a source can't be grouped meaningfully.
    acquisitionCampaign: acquisitionSource ? cleanLabel(obj.campaign) : null,
  };
}

/** Client side: record first touch once; later visits never overwrite it. */
export function rememberFirstTouch(
  storage: Pick<Storage, "getItem" | "setItem">,
  source: string | null,
  campaign: string | null
): void {
  const cleanSource = cleanLabel(source);
  if (!cleanSource || storage.getItem(FIRST_TOUCH_SOURCE_KEY)) return;
  storage.setItem(FIRST_TOUCH_SOURCE_KEY, cleanSource);
  const cleanCampaign = cleanLabel(campaign);
  if (cleanCampaign) storage.setItem(FIRST_TOUCH_CAMPAIGN_KEY, cleanCampaign);
}

/** Client side: the pair to send with guest start and signup. */
export function readFirstTouch(): { source?: string; campaign?: string } {
  try {
    const source = localStorage.getItem(FIRST_TOUCH_SOURCE_KEY) ?? undefined;
    const campaign = localStorage.getItem(FIRST_TOUCH_CAMPAIGN_KEY) ?? undefined;
    return source ? { source, campaign } : {};
  } catch {
    return {};
  }
}
