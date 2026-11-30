import { App } from "@slack/bolt";
import type { KnownBlock, WebClient } from "@slack/web-api";
import { investigateAlert, prHandoff } from "../lib/claude";
import { ingestAlert, knowledgeFor, pinResponse, recordResponse } from "../lib/engine";
import { describeImport, importRecords, recordsFromSlackMessages } from "../lib/import-log";
import { welcomeText } from "../lib/messages";
import { seedDemo } from "../lib/seed";
import { parseResponseNote } from "../lib/response-note";
import { classifySlackMessage } from "../lib/slack-classify";
import { pullSlackChannel } from "../lib/slack-history";
import { threadGuidance } from "../lib/slack-reply";
import { getStore, type Store } from "../lib/store";

const botToken = process.env.SLACK_BOT_TOKEN;
const appToken = process.env.SLACK_APP_TOKEN;

if (!botToken || !appToken) {
  console.error(
    [
      "Slack のトークンがありません。",
      "api.slack.com で slack/manifest.json からアプリを作り、Socket Mode のトークンを .env に置いてください。",
      "SLACK_BOT_TOKEN=xoxb-...",
      "SLACK_APP_TOKEN=xapp-...",
      "画面だけの確認は npm run dev で足ります。",
    ].join("\n"),
  );
  process.exit(1);
}

const store = getStore();
seedDemo(store);

const app = new App({
  token: botToken,
  appToken,
  socketMode: true,
});

const auth = await app.client.auth.test({ token: botToken });
const ownUserId = auth.user_id ?? "";
const ownBotId = auth.bot_id ?? "";

function defaultGroup(db: Store) {
  const name = process.env.TOBAN_DEFAULT_GROUP || "共通・初期";
  return (
    db.groupByName(name) ??
    db.groups()[0] ??
    db.insertGroup({ name, description: "最初の共有グループ" })
  );
}

async function ensureChannel(db: Store, slackChannelId: string): Promise<{ created: boolean; name: string; groupName: string; rooms: string[] }> {
  const existing = db.channelBySlackId(slackChannelId);
  const group = existing ? db.groupById(existing.groupId) : defaultGroup(db);
  if (!group) {
    throw new Error("方針グループがありません。");
  }
  if (existing) {
    const rooms = db.channels().filter((channel) => channel.groupId === group.id).map((channel) => channel.name);
    return { created: false, name: existing.name, groupName: group.name, rooms };
  }
  let name = slackChannelId;
  try {
    const info = await app.client.conversations.info({ channel: slackChannelId });
    if (info.channel && "name" in info.channel && info.channel.name) {
      name = info.channel.name;
    }
  } catch (error) {
    console.error("部屋の名前を取れなかったので ID のまま記録します。", error);
  }
  db.insertChannel({ name, slackChannelId, groupId: group.id });
  const rooms = db.channels().filter((channel) => channel.groupId === group.id).map((channel) => channel.name);
  return { created: true, name, groupName: group.name, rooms };
}

function alertText(result: ReturnType<typeof ingestAlert>): string {
  const lines = [result.rendered.title, ...result.rendered.paragraphs];
  if (result.repeatedRecently) {
    lines.push("この部屋では直近10分にも同じ種類が出ています。");
  }
  return lines.join("\n");
}

app.event("member_joined_channel", async ({ event, client }) => {
  if (event.user !== ownUserId) return;
  const channel = await ensureChannel(store, event.channel);
  if (!channel.created) return;
  await client.chat.postMessage({
    channel: event.channel,
    text: welcomeText(channel.groupName, channel.rooms),
  });
});

app.event("message", async ({ event, client }) => {
  const raw = event as {
    subtype?: string;
    bot_id?: string;
    user?: string;
    text?: string;
    channel?: string;
    ts?: string;
    thread_ts?: string;
  };
  if (!raw.channel || !raw.ts) return;
  const decision = classifySlackMessage({
    subtype: raw.subtype,
    botId: raw.bot_id,
    user: raw.user,
    text: raw.text,
    channel: raw.channel,
    ts: raw.ts,
    threadTs: raw.thread_ts,
    ownBotId,
    ownUserId,
  });
  if (decision.type === "ignore") return;

  if (decision.type === "reply") {
    const alert = store.eventByThread(decision.channel, decision.threadTs);
    if (!alert) return;
    const note = parseResponseNote(decision.text);
    recordResponse(store, {
      eventId: alert.id,
      author: decision.user,
      body: note.body,
      pin: note.playbook,
    });
    await replyOnThread(client, decision.channel, decision.threadTs, {
      text: note.playbook
        ? `一次対応として記録しました。\n${note.body}\n次の同じ種類では、その投稿のスレッドにこの手順を案内します。`
        : `対応を記録しました。\n次回は「前回はこう対応しました」として出します。\n毎回の手順にするなら「一次対応: 手順」と書いてください。`,
    });
    return;
  }

  await ensureChannel(store, decision.channel);
  const row = store.channelBySlackId(decision.channel);
  if (!row) return;
  const result = ingestAlert(store, {
    channelId: row.id,
    title: decision.text,
    body: decision.text,
    source: "slack",
    slackTs: decision.ts,
  });
  await replyOnThread(
    client,
    decision.channel,
    decision.ts,
    threadGuidance(alertText(result), result.eventId),
  );
});

app.action("pin_latest", async ({ ack, body, client }) => {
  await ack();
  const eventId = actionValue(body);
  if (!eventId || !("channel" in body) || !body.channel?.id) return;
  const responses = store
    .responses()
    .filter((response) => response.eventId === eventId);
  const latest = responses.at(-1);
  const thread = parentThreadTs(body);
  if (!latest) {
    await replyOnThread(client, body.channel.id, thread, {
      text: "先にこのスレッドへ対応を書いてください。一次対応にできる記録がまだありません。",
    });
    return;
  }
  pinResponse(store, latest.id);
  await replyOnThread(client, body.channel.id, thread, {
    text: `一次対応にしました。\n${latest.author}: ${latest.body}\n同じ方針グループの次のアラートでは、その投稿のスレッドにこの手順を案内します。`,
  });
});

app.action("investigate", async ({ ack, body, client }) => {
  await ack();
  const eventId = actionValue(body);
  if (!eventId || !("channel" in body) || !body.channel?.id) return;
  const event = store.eventById(eventId);
  const thread = parentThreadTs(body);
  if (!event) return;
  const kind = store.kindById(event.kindId);
  if (!kind) return;
  const knowledge = knowledgeFor(store, kind.id);
  const investigation = await investigateAlert({
    title: event.title,
    body: event.body,
    kindName: kind.name,
    guidance: knowledge.status === "known" ? knowledge.guidance : null,
  });
  store.insertInvestigation({
    eventId: event.id,
    mode: investigation.mode,
    summary: investigation.summary,
    locations: investigation.locations,
    proposedFix: investigation.proposedFix,
    confidence: investigation.confidence,
    raw: investigation.raw,
  });
  const places =
    investigation.locations.length === 0
      ? "箇所は特定できませんでした。"
      : investigation.locations
          .map((location) => `• \`${location.path}${location.line ? `:${location.line}` : ""}\` ${location.why}`)
          .join("\n");
  const handoff = prHandoff({
    kindName: kind.name,
    title: event.title,
    body: event.body,
    guidance: knowledge.status === "known" ? knowledge.guidance : null,
    investigation,
  });
  await replyOnThread(client, body.channel.id, thread, {
    text: [
      investigation.mode === "mock" ? "デモの見立てです。コードは変更していません。" : "Claude Code の読み取り結果です。コードは変更していません。",
      investigation.summary,
      places,
      `提案: ${investigation.proposedFix}`,
      "PR 用の依頼文:",
      handoff,
    ].join("\n"),
  });
});

app.command("/toban", async ({ command, ack, respond }) => {
  await ack();
  const text = command.text.trim();
  const channel = await ensureChannel(store, command.channel_id);
  const row = store.channelBySlackId(command.channel_id);
  if (!row) {
    await respond("この部屋を記録できませんでした。");
    return;
  }
  if (text === "" || text === "help") {
    await respond(
      [
        "当番",
        "`/toban group 名前` … この部屋の方針グループを変える。無ければ作る。",
        "`/toban groups` … グループ一覧",
        "`/toban kinds` … このグループの種類と一次対応",
        "`/toban import` … この部屋の過去ログを台帳へ入れる。部屋には書かない",
        `いまのグループは「${channel.groupName}」です。`,
      ].join("\n"),
    );
    return;
  }
  if (text === "groups") {
    const lines = store.groups().map((group) => {
      const rooms = store.channels().filter((item) => item.groupId === group.id).map((item) => item.name);
      return `• ${group.name}（${rooms.join("、") || "部屋なし"}） ${group.description}`;
    });
    await respond(lines.join("\n") || "グループはまだありません。");
    return;
  }
  if (text === "kinds") {
    const kinds = store.kinds().filter((kind) => kind.groupId === row.groupId);
    if (kinds.length === 0) {
      await respond(`「${channel.groupName}」にはまだ種類がありません。`);
      return;
    }
    const lines = kinds.map((kind) => {
      const knowledge = knowledgeFor(store, kind.id);
      const guidance = knowledge.status === "known" ? knowledge.guidance : "一次対応なし";
      return `• ${kind.name}: ${guidance}`;
    });
    await respond(lines.join("\n"));
    return;
  }
  if (text === "import") {
    try {
      const messages = await pullSlackChannel(botToken, command.channel_id);
      const report = importRecords(store, recordsFromSlackMessages(messages, row.name), {
        format: "slack",
        channel: row.id,
        source: "Slack履歴",
      });
      await respond(`過去ログを読みました。部屋には書いていません。\n${describeImport(report)}`);
    } catch (error) {
      await respond(error instanceof Error ? error.message : "過去ログを読めませんでした。");
    }
    return;
  }
  if (text.startsWith("group ")) {
    const name = text.slice("group ".length).trim();
    const created = store.groupByName(name) ?? store.insertGroup({
      name,
      description: "Slack から追加した方針グループ",
    });
    store.moveChannel(row.id, created.id);
    const rooms = store.channels().filter((item) => item.groupId === created.id).map((item) => item.name);
    await respond(`この部屋の方針グループを「${created.name}」にしました。共有する部屋: ${rooms.join("、")}`);
    return;
  }
  await respond("わかりません。`/toban help` を見てください。");
});

await app.start();
console.log("当番の Slack 接続を開始しました。");

async function replyOnThread(
  client: WebClient,
  channel: string,
  threadTs: string | undefined,
  message: { text: string; blocks?: KnownBlock[]; reply_broadcast?: false },
): Promise<void> {
  if (!threadTs) {
    console.error("スレッドの起点が無いので、部屋には書きません。");
    return;
  }
  await client.chat.postMessage({
    channel,
    thread_ts: threadTs,
    reply_broadcast: false,
    text: message.text,
    blocks: message.blocks,
  });
}

function parentThreadTs(body: unknown): string | undefined {
  if (!body || typeof body !== "object") return undefined;
  const record = body as {
    message?: { thread_ts?: string; ts?: string };
    container?: { thread_ts?: string; message_ts?: string };
  };
  return (
    record.message?.thread_ts ||
    record.container?.thread_ts ||
    record.message?.ts ||
    record.container?.message_ts
  );
}

function actionValue(body: unknown): string | null {
  if (!body || typeof body !== "object" || !("actions" in body)) return null;
  const actions = (body as { actions?: { value?: string }[] }).actions;
  const value = actions?.[0]?.value;
  return value || null;
}
