import type { Env } from "./types";

const MATCH_NOTIFICATION_TEXT = "☕ Mola vakti! İkiniz de hazırsınız.";

export async function sendBreakMatchNotification(env: Env): Promise<void> {
  const botToken = env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = env.TELEGRAM_CHAT_ID?.trim();

  if (!botToken || !chatId) {
    console.warn(
      JSON.stringify({
        message:
          "telegram notification skipped: missing TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID",
      }),
    );
    return;
  }

  const endpoint = `https://api.telegram.org/bot${botToken}/sendMessage`;

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        chat_id: chatId,
        text: MATCH_NOTIFICATION_TEXT,
      }),
    });

    if (!response.ok) {
      let details = "";
      try {
        details = (await response.text()).slice(0, 500);
      } catch {
        // Ignore body read error while logging non-OK response
      }
      console.error(
        JSON.stringify({
          message: "telegram sendMessage returned non-OK status",
          status: response.status,
          statusText: response.statusText,
          details,
        }),
      );
      return;
    }

    await response.body?.cancel();
  } catch (error) {
    console.error(
      JSON.stringify({
        message: "telegram sendMessage network error",
        error: error instanceof Error ? error.message : String(error),
      }),
    );
  }
}
