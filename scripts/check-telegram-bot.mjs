// Asks Telegram whether the bot may post in the channel. It never posts.
import { assertDailyShopChannel } from "./auto-post-plan.mjs";

const botToken = process.env.TELEGRAM_BOT_TOKEN;
const chatId = process.env.TELEGRAM_CHAT_ID;

assertDailyShopChannel(chatId);

async function ask(method, body = {}) {
  const response = await fetch(`https://api.telegram.org/bot${botToken}/${method}`, {
    body: JSON.stringify(body),
    headers: { "Content-Type": "application/json" },
    method: "POST",
    signal: AbortSignal.timeout(30_000)
  });
  const result = await response.json();

  if (!response.ok || !result.ok) {
    throw new Error(`Telegram refused ${method}: ${result.description || response.statusText}`);
  }

  return result.result;
}

const bot = await ask("getMe");
const channel = await ask("getChat", { chat_id: chatId });
const member = await ask("getChatMember", { chat_id: chatId, user_id: bot.id });

if (member.status !== "administrator" || !member.can_post_messages) {
  throw new Error(`@${bot.username} is not allowed to post in "${channel.title}". Make it an administrator with "Post messages".`);
}

console.log(`@${bot.username} can post in "${channel.title}". Nothing was posted.`);
