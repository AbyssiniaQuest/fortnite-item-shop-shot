import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { planAutoPost } from "./auto-post-plan.mjs";

const CONFIG = "public/auto-post-config.json";
const FILES = [CONFIG, "public/shop-data.json"];

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8" });
}

function read() {
  return JSON.parse(fs.readFileSync(CONFIG, "utf8"));
}

function commit(config, message) {
  fs.writeFileSync(CONFIG, `${JSON.stringify(config, null, 2)}\n`);
  git("add", ...FILES);
  git("commit", "-m", message);
}

// The day is recorded before the post goes out. If that fails, nothing is posted,
// so two runs can never post the same day. Returns null when the day is already taken.
export function claimDay({ evenIfPosted = false } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    git("pull", "--rebase", "--autostash");
    const config = read();

    if (!evenIfPosted) {
      const plan = planAutoPost({ config });

      if (!plan.due) {
        console.log(plan.reason);
        return null;
      }
    }

    commit({ ...config, lastPostedAt: new Date().toISOString() }, "Record Telegram auto-post");

    try {
      git("push");
      return { caption: config.caption, previous: config.lastPostedAt ?? null };
    } catch (error) {
      // Someone else pushed in between: drop this record and look again.
      git("reset", "--soft", "HEAD~1");
      git("checkout", "HEAD", "--", CONFIG);

      if (attempt === 3) {
        throw new Error("The post could not be recorded, so nothing was posted.", { cause: error });
      }
    }
  }
}

// Only after Telegram itself said no, so a later run may try again.
export function releaseDay(previous) {
  git("pull", "--rebase", "--autostash");
  commit({ ...read(), lastPostedAt: previous }, "Telegram refused the auto-post");
  git("push");
}
