// Rehearsal only: stands in for Telegram, so nothing leaves this machine.
globalThis.fetch = async (url, options = {}) => {
  const method = String(url).split("/").pop();
  const form = options.body;
  const isForm = form instanceof FormData;
  const files = isForm ? [...form.values()].filter((value) => value instanceof Blob) : [];
  const media = isForm && form.get("media") ? JSON.parse(form.get("media")) : [];
  console.log(
    `FAKE TELEGRAM ${new Date().toISOString()} ${method}: chat=${isForm ? form.get("chat_id") : options.body}, ` +
      `pictures=${files.length} (${files.map((file) => `${file.name} ${Math.round(file.size / 1000)} kB`).join(", ")}), ` +
      `text=${JSON.stringify(media[0]?.caption ?? null)}`
  );
  return Response.json({ ok: true, result: { id: 1, status: "administrator", can_post_messages: true, title: "fake", username: "fake" } });
};
