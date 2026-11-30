import { looksLikeAlert } from "./fingerprint";
import { TobanError } from "./errors";

type SlackPage = {
  ok?: boolean;
  error?: string;
  messages?: unknown[];
  response_metadata?: { next_cursor?: string };
};

export async function pullSlackChannel(token: string, channel: string): Promise<unknown[]> {
  const parents: unknown[] = [];
  let cursor = "";
  for (let page = 0; page < 3; page += 1) {
    const data = await slackApi(token, "conversations.history", {
      channel,
      limit: "100",
      ...(cursor ? { cursor } : {}),
    });
    parents.push(...(data.messages ?? []));
    cursor = data.response_metadata?.next_cursor ?? "";
    if (!cursor) break;
  }

  const all = [...parents];
  let fetched = 0;
  for (const message of parents) {
    if (fetched >= 30) break;
    if (!message || typeof message !== "object") continue;
    const row = message as { ts?: string; text?: string; reply_count?: number };
    if (!row.ts || !row.reply_count || row.reply_count < 1) continue;
    if (!looksLikeAlert(row.text ?? "")) continue;
    fetched += 1;
    const data = await slackApi(token, "conversations.replies", {
      channel,
      ts: row.ts,
      limit: "100",
    });
    for (const reply of data.messages ?? []) {
      if (!reply || typeof reply !== "object") continue;
      if ((reply as { ts?: string }).ts === row.ts) continue;
      all.push(reply);
    }
  }
  return all;
}

async function slackApi(token: string, method: string, params: Record<string, string>): Promise<SlackPage> {
  const url = new URL(`https://slack.com/api/${method}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new TobanError("Slack に接続できませんでした。");
  }
  const data = (await response.json()) as SlackPage;
  if (!data.ok) {
    console.error("Slack の履歴取得に失敗しました。", data.error);
    throw new TobanError(slackErrorText(data.error));
  }
  return data;
}

function slackErrorText(error: string | undefined): string {
  if (error === "not_in_channel") return "当番がその部屋に入っていません。";
  if (error === "missing_scope") return "Slack の権限が足りません。履歴の権限を付けて入れ直してください。";
  if (error === "invalid_auth" || error === "not_authed") return "Slack のトークンが違います。";
  return "Slack の履歴を読めませんでした。";
}
