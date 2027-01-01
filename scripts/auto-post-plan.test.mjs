import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { assertDailyShopChannel, planAutoPost } from "./auto-post-plan.mjs";

const config = { enabled: true, intervalDays: 1, lastPostedAt: "2027-01-01T13:00:02.000Z", postAt: "16:00" };
const plan = (now, changes = {}, tokenSaved = true) =>
  planAutoPost({ config: { ...config, ...changes }, now: new Date(now), tokenSaved });

test("posts at 16:00 in Addis Ababa, which is 13:00 UTC", () => {
  const result = plan("2027-01-02T09:00:00Z");

  assert.equal(result.due, true);
  assert.equal(result.target.toISOString(), "2027-01-02T13:00:00.000Z");
  assert.equal(result.waitMs, (4 * 60 - 25) * 60_000);
});

test("the time is one setting", () => {
  assert.equal(plan("2027-01-02T05:00:00Z", { postAt: "10:00" }).target.toISOString(), "2027-01-02T07:00:00.000Z");
  assert.throws(() => plan("2027-01-02T05:00:00Z", { postAt: "4 PM" }));
});

test("a run that is too early leaves the day to a later one", () => {
  assert.equal(plan("2027-01-02T07:19:00Z").due, false);
  assert.equal(plan("2027-01-02T07:21:00Z").due, true);
  assert.equal(plan("2027-01-01T22:30:00Z").due, false); // 01:30 on Jan 2 in Addis Ababa
});

test("a late run posts at once, until the evening", () => {
  assert.deepEqual([plan("2027-01-02T15:00:00Z").due, plan("2027-01-02T15:00:00Z").waitMs], [true, 0]);
  assert.equal(plan("2027-01-02T17:01:00Z").due, false);
});

test("one post a day", () => {
  assert.equal(plan("2027-01-02T12:00:00Z", { lastPostedAt: "2027-01-02T12:59:31Z" }).due, false);
  assert.equal(plan("2027-01-02T13:10:00Z", { lastPostedAt: "2027-01-02T12:59:31Z" }).due, false);
  assert.equal(plan("2027-01-03T12:00:00Z", { lastPostedAt: "2027-01-02T12:59:31Z" }).due, true);
  assert.equal(plan("2027-01-03T12:00:00Z", { intervalDays: 2, lastPostedAt: "2027-01-02T12:59:31Z" }).due, false);
});

test("switched off or without a token nothing is posted", () => {
  assert.equal(plan("2027-01-02T12:00:00Z", { enabled: false }).due, false);
  assert.equal(plan("2027-01-02T12:00:00Z", {}, false).due, false);
});

test("never the main channel", () => {
  for (const chat of ["@abyssinia_quest", "@Abyssinia_Quest", "-1001189368415", "", undefined]) {
    assert.throws(() => assertDailyShopChannel(chat));
  }
  assertDailyShopChannel("-1005923337124");

  const workflow = fs.readFileSync(".github/workflows/auto-post-telegram.yml", "utf8");
  assert.deepEqual(workflow.match(/TELEGRAM_CHAT_ID: .*/g), ['TELEGRAM_CHAT_ID: "-1005923337124"']);
});

test("the settings panel keeps the time and the last post", () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "auto-post-")), "config.json");
  fs.writeFileSync(file, JSON.stringify(config));
  execFileSync("node", ["scripts/apply-auto-post-settings.mjs"], {
    env: {
      ...process.env,
      AUTO_POST_CONFIG_PATH: file,
      ISSUE_BODY: "Enabled: false\nInterval-Days: 3\nCaption:\n```text\nNew words\n```"
    }
  });
  assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), {
    ...config,
    caption: "New words",
    enabled: false,
    intervalDays: 3
  });
});

test("only one of two runs gets the day, and a refusal frees it", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "auto-post-"));
  const claim = path.resolve("scripts/auto-post-claim.mjs");
  const git = (cwd, ...args) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd, stdio: "pipe" });
  // The hour does not matter here, so the post is set to the current minute.
  const postAt = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(11, 16);
  const run = (cwd, code) =>
    execFileSync("node", ["--input-type=module", "-e", `import * as c from ${JSON.stringify(claim)}; ${code}`], {
      cwd,
      encoding: "utf8",
      env: {
        ...process.env,
        GIT_AUTHOR_EMAIL: "t@example.com",
        GIT_AUTHOR_NAME: "t",
        GIT_COMMITTER_EMAIL: "t@example.com",
        GIT_COMMITTER_NAME: "t"
      },
      stdio: "pipe"
    })
      .trim()
      .split("\n")
      .at(-1);

  git(root, "init", "-q", "--bare", "-b", "main", "remote.git");
  git(root, "clone", "-q", "remote.git", "a");
  fs.mkdirSync(path.join(root, "a/public"));
  fs.writeFileSync(path.join(root, "a/public/auto-post-config.json"), JSON.stringify({ ...config, caption: "Hi", postAt }));
  fs.writeFileSync(path.join(root, "a/public/shop-data.json"), "{}");
  git(path.join(root, "a"), "add", ".");
  git(path.join(root, "a"), "commit", "-q", "-m", "start");
  git(path.join(root, "a"), "push", "-q", "origin", "HEAD:main");
  git(root, "clone", "-q", "remote.git", "b");
  // The build leaves a changed shop file behind.
  fs.writeFileSync(path.join(root, "b/public/shop-data.json"), '{"new":true}');

  const claimed = JSON.parse(run(path.join(root, "a"), "console.log(JSON.stringify(c.claimDay()))"));
  assert.deepEqual(claimed, { caption: "Hi", previous: config.lastPostedAt });
  assert.equal(run(path.join(root, "b"), "console.log(JSON.stringify(c.claimDay()))"), "null");

  run(path.join(root, "a"), `c.releaseDay(${JSON.stringify(config.lastPostedAt)})`);
  assert.equal(JSON.parse(run(path.join(root, "b"), "console.log(JSON.stringify(c.claimDay()))")).caption, "Hi");
});
