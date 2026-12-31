import fs from "node:fs";

const CHANNEL_PAGE = "https://t.me/s/abyssinia_quest";

const config = JSON.parse(fs.readFileSync("public/auto-post-config.json", "utf8"));
const intervalDays = Math.min(Math.max(Number(config.intervalDays) || 1, 1), 30);

function dateKey(value) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "Africa/Nairobi",
    year: "numeric"
  }).formatToParts(value);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));

  return `${values.year}-${values.month}-${values.day}`;
}

function calendarDaysBetween(from, to) {
  const fromTime = Date.parse(`${from}T00:00:00Z`);
  const toTime = Date.parse(`${to}T00:00:00Z`);

  return Math.floor((toTime - fromTime) / 86_400_000);
}

async function shopPostedToday() {
  const response = await fetch(CHANNEL_PAGE, { signal: AbortSignal.timeout(30_000) });
  const html = await response.text();
  const messages = html.split('<div class="tgme_widget_message_wrap').slice(1);

  if (!response.ok || !messages.length) {
    throw new Error("The channel page could not be read, so nothing is posted this time.");
  }

  return messages.some((message) => {
    const text = message
      .match(/<div class="tgme_widget_message_text[^>]*>([\s\S]*?)<\/div>/)?.[1]
      ?.replace(/<[^>]+>/g, "")
      .replace(/&#0?39;|&rsquo;|\u2019/g, "'");
    const time = message.match(/<time datetime="([^"]+)" class="time"/)?.[1];

    return Boolean(text && time && /today'?s item shop/i.test(text) && dateKey(new Date(time)) === today);
  });
}

const today = dateKey(new Date());
const lastPostedDate = config.lastPostedAt ? dateKey(new Date(config.lastPostedAt)) : null;
const elapsedDays = lastPostedDate ? calendarDaysBetween(lastPostedDate, today) : Number.POSITIVE_INFINITY;
// Without the bot token nothing can be posted, so wait quietly instead of failing every 15 minutes.
const tokenSaved = process.env.BOT_TOKEN_SAVED !== "false";
const intervalReached = Boolean(config.enabled) && tokenSaved && elapsedDays >= intervalDays;
// The workflow runs many times a day, so the channel itself is the final check against posting twice.
const alreadyPosted = intervalReached && (await shopPostedToday());
const due = intervalReached && !alreadyPosted;

if (process.env.GITHUB_OUTPUT) {
  fs.appendFileSync(
    process.env.GITHUB_OUTPUT,
    `enabled=${Boolean(config.enabled)}\ndue=${due}\ninterval_days=${intervalDays}\ntoken_saved=${tokenSaved}\n`
  );
}

console.log(
  !tokenSaved
    ? "TELEGRAM_BOT_TOKEN is not saved in the repository's Actions secrets yet, so nothing is posted."
    : config.enabled
    ? alreadyPosted
      ? `The shop is already on the channel today (${today}).`
      : due
      ? `Auto post is due today (${today}).`
      : `Next post is not due yet; ${elapsedDays}/${intervalDays} days elapsed.`
    : "Auto posting is disabled."
);
