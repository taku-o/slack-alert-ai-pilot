import { TobanError } from "./errors";

export function threadGuidance(text: string, eventId: string) {
  return {
    text,
    reply_broadcast: false as const,
    blocks: [
      {
        type: "section" as const,
        text: { type: "mrkdwn" as const, text },
      },
      {
        type: "actions" as const,
        block_id: eventId,
        elements: [
          {
            type: "button" as const,
            action_id: "pin_latest",
            value: eventId,
            text: { type: "plain_text" as const, text: "最新の返信を一次対応にする" },
          },
          {
            type: "button" as const,
            action_id: "investigate",
            value: eventId,
            text: { type: "plain_text" as const, text: "原因の箇所を調べる" },
          },
        ],
      },
    ],
  };
}

export async function postGuidanceThread(input: {
  token: string;
  channel: string;
  threadTs: string;
  text: string;
  eventId: string;
}): Promise<void> {
  if (!input.threadTs.trim()) {
    throw new TobanError("スレッドの起点が無いので、部屋には書きません。");
  }
  let response: Response;
  try {
    response = await fetch("https://slack.com/api/chat.postMessage", {
      method: "POST",
      headers: {
        authorization: `Bearer ${input.token}`,
        "content-type": "application/json; charset=utf-8",
      },
      body: JSON.stringify({
        channel: input.channel,
        thread_ts: input.threadTs,
        ...threadGuidance(input.text, input.eventId),
      }),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw new TobanError("Slack に接続できませんでした。");
  }
  const data = (await response.json()) as { ok?: boolean; error?: string };
  if (!data.ok) {
    console.error("スレッドへの返信に失敗しました。", data.error);
    throw new TobanError("Slack のスレッドに返せませんでした。");
  }
}
