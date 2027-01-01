import fs from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { planAutoPost } from "./auto-post-plan.mjs";

const config = JSON.parse(fs.readFileSync("public/auto-post-config.json", "utf8"));
// Without the bot token nothing can be posted, so wait quietly instead of failing.
const tokenSaved = process.env.BOT_TOKEN_SAVED !== "false";
const plan = planAutoPost({ config, tokenSaved });

console.log(plan.reason);

if (process.env.GITHUB_OUTPUT) {
  fs.appendFileSync(process.env.GITHUB_OUTPUT, `due=${plan.due}\ntoken_saved=${tokenSaved}\n`);
}

// GitHub starts scheduled runs hours late, so an early run waits here until it is time to make the pictures.
if (plan.due && process.env.WAIT_FOR_POST_TIME === "true" && plan.waitMs > 0) {
  console.log(`Waiting ${Math.round(plan.waitMs / 60_000)} minutes before making the pictures.`);
  await sleep(plan.waitMs);
}
