import { looksLikeAlert } from "./fingerprint";

export type SlackDecision =
  | { type: "ignore"; reason: string }
  | {
      type: "reply";
      channel: string;
      threadTs: string;
      text: string;
      user: string;
    }
  | { type: "alert"; channel: string; text: string; ts: string };

export function classifySlackMessage(input: {
  subtype?: string;
  botId?: string;
  user?: string;
  text?: string;
  channel: string;
  ts: string;
  threadTs?: string;
  ownBotId?: string;
  ownUserId?: string;
}): SlackDecision {
  if (input.subtype && input.subtype !== "bot_message") {
    return { type: "ignore", reason: "編集や参加通知はアラートにしない" };
  }
  if (input.ownUserId && input.user === input.ownUserId) {
    return { type: "ignore", reason: "当番自身の投稿" };
  }
  if (input.ownBotId && input.botId === input.ownBotId) {
    return { type: "ignore", reason: "当番自身の投稿" };
  }
  const text = (input.text ?? "").trim();
  const inThread = Boolean(input.threadTs && input.threadTs !== input.ts);
  if (inThread) {
    if (!text || input.botId) {
      return { type: "ignore", reason: "スレッド内の空投稿やボット投稿は対応メモにしない" };
    }
    return {
      type: "reply",
      channel: input.channel,
      threadTs: input.threadTs as string,
      text,
      user: input.user || "slack",
    };
  }
  if (!text || !looksLikeAlert(text)) {
    return { type: "ignore", reason: "アラートの形ではない" };
  }
  return { type: "alert", channel: input.channel, text, ts: input.ts };
}
