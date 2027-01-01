// Decides what one workflow run should do. No network and no files here, so it can be tested.
// The only time setting is "postAt" in public/auto-post-config.json, on the clock of Addis Ababa.
export const TIME_ZONE = "Africa/Addis_Ababa";
const UTC_OFFSET = "+03:00"; // Ethiopia has no summer time.
const DEFAULT_POST_AT = "16:00";
const MINUTE = 60_000;

// The pictures take a few minutes to make, so they are started this long before the post.
export const PREPARE_MS = 25 * MINUTE;
// A GitHub job may last 6 hours, so a run that starts earlier than this leaves the day to a later run.
export const LONGEST_WAIT_MS = 340 * MINUTE;
// A run that GitHub started too late still posts, but not in the evening.
export const LATEST_MS = 4 * 60 * MINUTE;

// The daily shop never goes to the main channel.
const MAIN_CHANNEL = ["@abyssinia_quest", "-1001189368415"];

export function assertDailyShopChannel(chatId) {
  const value = String(chatId || "").trim().toLowerCase();

  if (!value) {
    throw new Error("TELEGRAM_CHAT_ID must be configured.");
  }

  if (MAIN_CHANNEL.includes(value)) {
    throw new Error("The daily shop must not be posted on the main channel, so nothing was posted.");
  }
}

export function dayKey(value) {
  return new Intl.DateTimeFormat("en-CA", {
    day: "2-digit",
    month: "2-digit",
    timeZone: TIME_ZONE,
    year: "numeric"
  }).format(value);
}

export function postTime(config, now) {
  const postAt = config.postAt || DEFAULT_POST_AT;

  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(postAt)) {
    throw new Error(`"postAt" must be a 24-hour time like "16:00", not "${postAt}".`);
  }

  return new Date(`${dayKey(now)}T${postAt}:00${UTC_OFFSET}`);
}

export function planAutoPost({ config, now = new Date(), tokenSaved = true }) {
  const today = dayKey(now);
  const target = postTime(config, now);
  const intervalDays = Math.min(Math.max(Number(config.intervalDays) || 1, 1), 30);
  const elapsedDays = config.lastPostedAt
    ? Math.round((Date.parse(today) - Date.parse(dayKey(new Date(config.lastPostedAt)))) / 86_400_000)
    : Number.POSITIVE_INFINITY;
  const untilPost = target.getTime() - now.getTime();
  const skip = (reason) => ({ due: false, reason, target, waitMs: 0 });

  if (!config.enabled) {
    return skip("Auto posting is disabled.");
  }

  if (!tokenSaved) {
    return skip("TELEGRAM_BOT_TOKEN is not saved in the repository's Actions secrets yet, so nothing is posted.");
  }

  if (elapsedDays < intervalDays) {
    return skip(`Next post is not due yet; ${elapsedDays}/${intervalDays} days elapsed.`);
  }

  if (untilPost > LONGEST_WAIT_MS) {
    return skip(`Too early for today's post (${today} at ${config.postAt || DEFAULT_POST_AT}); a later run does it.`);
  }

  if (-untilPost > LATEST_MS) {
    return skip("Too late for today's post; the next one is tomorrow.");
  }

  return {
    due: true,
    reason:
      untilPost > 0
        ? `Today's post is due at ${target.toISOString()}.`
        : "Today's post is late, so it goes out as soon as the pictures are ready.",
    target,
    waitMs: Math.max(0, untilPost - PREPARE_MS)
  };
}
