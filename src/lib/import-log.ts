import { ingestAlert, recordResponse } from "./engine";
import { TobanError } from "./errors";
import { looksLikeAlert } from "./fingerprint";
import type { ChannelRow, GroupRow, Store } from "./store";
import type { AlertStatus } from "./types";

export type ImportFormat = "json" | "jsonl" | "csv" | "alertmanager" | "slack" | "text";

export type ImportResponse = {
  author: string;
  body: string;
  pin: boolean;
  at: string | null;
};

export type ImportRecord = {
  channelRef: string | null;
  title: string;
  body: string;
  labels: Record<string, string>;
  status: AlertStatus;
  at: string | null;
  slackTs: string | null;
  responses: ImportResponse[];
};

export type ImportReport = {
  format: ImportFormat;
  alerts: number;
  newKinds: number;
  responses: number;
  skipped: number;
  channelsCreated: number;
  errors: string[];
};

const MAX_TEXT = 500_000;
const MAX_RECORDS = 400;
const MAX_ERRORS = 12;

export function parseAlertLog(text: string): { format: ImportFormat; records: ImportRecord[] } {
  const cleaned = text.replace(/^\uFEFF/, "").trim();
  if (!cleaned) {
    throw new TobanError("ログが空です。");
  }
  if (cleaned.length > MAX_TEXT) {
    throw new TobanError("ログは 50 万文字までです。");
  }
  const parsed = parseBody(cleaned);
  if (parsed.records.length === 0) {
    throw new TobanError(
      "アラートが見つかりませんでした。[FIRING] や アラート:、alertname の形にしてください。",
    );
  }
  if (parsed.records.length > MAX_RECORDS) {
    throw new TobanError(`一度に読めるのは ${MAX_RECORDS} 件までです。ファイルを分けてください。`);
  }
  return parsed;
}

export function importAlertLog(
  store: Store,
  input: { text: string; channel?: string; source?: string },
): ImportReport {
  const parsed = parseAlertLog(input.text);
  return importRecords(store, parsed.records, {
    format: parsed.format,
    channel: input.channel,
    source: input.source,
  });
}

export function importRecords(
  store: Store,
  records: ImportRecord[],
  options: { format: ImportFormat; channel?: string; source?: string },
): ImportReport {
  const report: ImportReport = {
    format: options.format,
    alerts: 0,
    newKinds: 0,
    responses: 0,
    skipped: 0,
    channelsCreated: 0,
    errors: [],
  };
  const ordered = records
    .map((record, index) => ({ record, index }))
    .sort((left, right) => {
      const leftTime = left.record.at ? Date.parse(left.record.at) : Number.POSITIVE_INFINITY;
      const rightTime = right.record.at ? Date.parse(right.record.at) : Number.POSITIVE_INFINITY;
      const leftValue = Number.isNaN(leftTime) ? Number.POSITIVE_INFINITY : leftTime;
      const rightValue = Number.isNaN(rightTime) ? Number.POSITIVE_INFINITY : rightTime;
      if (leftValue !== rightValue) return leftValue - rightValue;
      return left.index - right.index;
    });

  for (const item of ordered) {
    const title = item.record.title.trim();
    try {
      const channel = resolveChannel(store, item.record.channelRef, options.channel, report);
      if (!channel) {
        pushError(report, `「${title || "無題"}」に部屋がありません。`);
        continue;
      }
      const at = item.record.at ? readTime(item.record.at) : null;
      if (item.record.at && !at) {
        pushError(report, `時刻を読めませんでした: ${title}`);
        continue;
      }
      if (item.record.slackTs && store.eventByChannelSlackTs(channel.id, item.record.slackTs)) {
        report.skipped += 1;
        continue;
      }
      if (at && store.eventByStamp(channel.id, title, at)) {
        report.skipped += 1;
        continue;
      }
      const result = ingestAlert(store, {
        channelId: channel.id,
        title,
        body: item.record.body,
        labels: item.record.labels,
        status: item.record.status,
        source: options.source ?? "取り込み",
        slackTs: item.record.slackTs,
        createdAt: at ?? undefined,
      });
      report.alerts += 1;
      if (result.created) report.newKinds += 1;
      for (const note of item.record.responses) {
        const notedAt = note.at ? readTime(note.at) : null;
        recordResponse(store, {
          eventId: result.eventId,
          author: note.author,
          body: note.body,
          pin: note.pin,
          createdAt: notedAt ?? undefined,
        });
        report.responses += 1;
      }
    } catch (error) {
      pushError(report, error instanceof Error ? error.message : "読み込めませんでした。");
    }
  }
  return report;
}

export function describeImport(report: ImportReport): string {
  const names: Record<ImportFormat, string> = {
    json: "JSON",
    jsonl: "JSONL",
    csv: "CSV",
    alertmanager: "Alertmanager",
    slack: "Slack の履歴",
    text: "テキスト",
  };
  const lines = [
    `${names[report.format]}から ${report.alerts} 件を記録しました。`,
    `新しい種類 ${report.newKinds}、対応メモ ${report.responses}、重複で飛ばした件数 ${report.skipped}。`,
  ];
  if (report.channelsCreated > 0) {
    lines.push(`部屋を ${report.channelsCreated} つ足し、共通の方針グループに入れました。`);
  }
  lines.push(...report.errors);
  return lines.join("\n");
}

export function recordsFromSlackMessages(messages: unknown[], channelName: string | null = null): ImportRecord[] {
  const parents = new Map<string, ImportRecord>();
  const order: string[] = [];
  for (const message of messages) {
    if (!isSlackMessage(message)) continue;
    if (message.subtype && message.subtype !== "bot_message") continue;
    const text = message.text.trim();
    if (!text || !message.ts) continue;
    const inThread = Boolean(message.thread_ts && message.thread_ts !== message.ts);
    if (inThread) {
      const parent = parents.get(message.thread_ts as string);
      if (!parent || message.bot_id) continue;
      const note = slackNote(text, message.user || "slack");
      if (!note) continue;
      parent.responses.push({ ...note, at: slackTime(message.ts) });
      continue;
    }
    if (!looksLikeAlert(text)) continue;
    parents.set(message.ts, {
      channelRef: channelName,
      title: text,
      body: "",
      labels: {},
      status: /\[RESOLVED/i.test(text) || /【復旧】/.test(text) ? "resolved" : "firing",
      at: slackTime(message.ts),
      slackTs: message.ts,
      responses: [],
    });
    order.push(message.ts);
  }
  return order.map((ts) => parents.get(ts) as ImportRecord);
}

function parseBody(text: string): { format: ImportFormat; records: ImportRecord[] } {
  if (text.startsWith("{") || text.startsWith("[")) {
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new TobanError("JSON を読めませんでした。");
    }
    return parseJson(json);
  }
  if (looksLikeCsv(text)) {
    return { format: "csv", records: parseCsv(text) };
  }
  if (looksLikeJsonl(text)) {
    return { format: "jsonl", records: parseJsonl(text) };
  }
  return { format: "text", records: parseText(text) };
}

function parseJson(value: unknown): { format: ImportFormat; records: ImportRecord[] } {
  if (Array.isArray(value)) {
    if (value.length === 0) return { format: "json", records: [] };
    if (value.every((item) => isAlertmanagerEnvelope(item))) {
      return {
        format: "alertmanager",
        records: value.flatMap((item) => recordsFromAlertmanager(item as Record<string, unknown>)),
      };
    }
    if (isSlackMessage(value[0])) {
      return { format: "slack", records: recordsFromSlackMessages(value) };
    }
    return { format: "json", records: value.flatMap((item) => optionalRecord(recordFromUnknown(item))) };
  }
  if (!value || typeof value !== "object") return { format: "json", records: [] };
  const row = value as Record<string, unknown>;
  if (Array.isArray(row.alerts)) {
    return { format: "alertmanager", records: recordsFromAlertmanager(row) };
  }
  if (Array.isArray(row.messages)) {
    return {
      format: "slack",
      records: recordsFromSlackMessages(row.messages, slackChannelName(row)),
    };
  }
  return { format: "json", records: optionalRecord(recordFromUnknown(row)) };
}

function parseJsonl(text: string): ImportRecord[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) => {
      try {
        return optionalRecord(recordFromUnknown(JSON.parse(line)));
      } catch {
        return [];
      }
    });
}

function parseCsv(text: string): ImportRecord[] {
  const lines = text.split(/\r?\n/).filter((line) => line.trim());
  const header = splitCsvLine(lines[0] ?? "").map(normalizeHeader);
  const take = (cells: string[], name: string) => {
    const index = header.indexOf(name);
    return index >= 0 ? (cells[index] ?? "").trim() : "";
  };
  const records: ImportRecord[] = [];
  for (const line of lines.slice(1)) {
    const cells = splitCsvLine(line);
    const title = take(cells, "title");
    if (!title) continue;
    const response = take(cells, "response");
    let labels: Record<string, string> = {};
    if (take(cells, "labels")) {
      try {
        labels = labelMap(JSON.parse(take(cells, "labels")));
      } catch {
        labels = {};
      }
    }
    const at = take(cells, "at") || null;
    records.push({
      channelRef: take(cells, "channel") || null,
      title,
      body: take(cells, "body"),
      labels,
      status: /resolved|復旧/i.test(take(cells, "status")) ? "resolved" : "firing",
      at,
      slackTs: take(cells, "slackts") || null,
      responses: response
        ? [
            {
              author: take(cells, "author") || "取り込み",
              body: response,
              pin: /^(1|true|yes|y|定石|方針|一次対応)$/i.test(take(cells, "pin")),
              at,
            },
          ]
        : [],
    });
  }
  return records;
}

function parseText(text: string): ImportRecord[] {
  const records: ImportRecord[] = [];
  let channel: string | null = null;
  let current: ImportRecord | null = null;
  const flush = () => {
    if (!current) return;
    current.body = current.body.trim();
    records.push(current);
    current = null;
  };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line === "---") continue;
    const channelLine = line.match(/^(?:部屋|channel|room)\s*[:：]\s*(.+)$/i);
    if (channelLine) {
      flush();
      channel = channelLine[1].trim();
      continue;
    }
    const note = line.match(/^(一次対応|こう対応する|こう対応|対応|メモ|定石にする|定石|方針)\s*[:：]\s*([\s\S]+)$/);
    if (note && current) {
      const parts = splitAuthor(note[2].trim(), "取り込み");
      current.responses.push({
        author: parts.author,
        body: parts.body,
        pin: note[1] === "定石" || note[1] === "定石にする" || note[1] === "方針" || note[1] === "一次対応" || note[1] === "こう対応する" || note[1] === "こう対応",
        at: null,
      });
      continue;
    }
    const timed = line.match(
      /^(\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?Z?)?)\s+(.+)$/,
    );
    const content = timed ? timed[2] : line;
    if (looksLikeAlert(content)) {
      flush();
      current = {
        channelRef: channel,
        title: content,
        body: "",
        labels: {},
        status: /\[RESOLVED/i.test(content) || /【復旧】/.test(content) ? "resolved" : "firing",
        at: timed ? timed[1] : null,
        slackTs: null,
        responses: [],
      };
      continue;
    }
    if (current) current.body = current.body ? `${current.body}\n${line}` : line;
  }
  flush();
  return records;
}

function recordsFromAlertmanager(envelope: Record<string, unknown>): ImportRecord[] {
  if (!Array.isArray(envelope.alerts)) return [];
  return envelope.alerts.flatMap((alert) => {
    if (!alert || typeof alert !== "object") return [];
    const row = alert as Record<string, unknown>;
    const labels = labelMap(row.labels);
    const annotations = labelMap(row.annotations);
    const name = labels.alertname || annotations.summary;
    if (!name) return [];
    const status = row.status === "resolved" || envelope.status === "resolved" ? "resolved" : "firing";
    return [
      {
        channelRef: labels.channel || labels.slack_channel || stringValue(envelope.channel),
        title: status === "resolved" ? `[RESOLVED] ${name}` : `[FIRING:1] ${name}`,
        body: annotations.description || annotations.summary || "",
        labels,
        status,
        at: stringValue(row.startsAt) || stringValue(row.endsAt),
        slackTs: labels.slack_ts,
        responses: [],
      } satisfies ImportRecord,
    ];
  });
}

function recordFromUnknown(value: unknown): ImportRecord | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  const labels = labelMap(row.labels);
  const title =
    stringValue(row.title) || stringValue(row.alertname) || stringValue(row.name) || labels.alertname;
  if (!title) return null;
  return {
    channelRef:
      stringValue(row.channel) ||
      stringValue(row.channelId) ||
      stringValue(row.room) ||
      labels.channel,
    title,
    body: stringValue(row.body) || stringValue(row.description) || "",
    labels,
    status: row.status === "resolved" ? "resolved" : "firing",
    at:
      stringValue(row.at) ||
      stringValue(row.createdAt) ||
      stringValue(row.timestamp) ||
      stringValue(row.time),
    slackTs: stringValue(row.slackTs) || stringValue(row.slack_ts) || stringValue(row.thread_ts),
    responses: responsesFrom(row),
  };
}

function responsesFrom(row: Record<string, unknown>): ImportResponse[] {
  const list = Array.isArray(row.responses) ? row.responses : Array.isArray(row.notes) ? row.notes : null;
  if (list) {
    return list.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const note = item as Record<string, unknown>;
      const body = stringValue(note.body) || stringValue(note.text);
      if (!body) return [];
      return [
        {
          author: stringValue(note.author) || stringValue(note.user) || "取り込み",
          body,
          pin: note.pin === true || note.pinned === true,
          at: stringValue(note.at) || stringValue(note.createdAt),
        },
      ];
    });
  }
  const body = stringValue(row.response) || stringValue(row.note);
  if (!body) return [];
  return [
    {
      author: stringValue(row.author) || "取り込み",
      body,
      pin: row.pin === true || row.pinned === true,
      at: null,
    },
  ];
}

function resolveChannel(
  store: Store,
  ref: string | null,
  fallback: string | undefined,
  report: ImportReport,
): ChannelRow | null {
  const key = (ref || fallback || "").trim();
  if (!key) return null;
  const found = store.channelById(key) || store.channelByName(key) || store.channelBySlackId(key);
  if (found) return found;
  const slack = /^[CGD][A-Z0-9]{8,}$/.test(key);
  report.channelsCreated += 1;
  return store.insertChannel({
    name: key,
    slackChannelId: slack ? key : null,
    groupId: defaultGroup(store).id,
  });
}

function defaultGroup(store: Store): GroupRow {
  const name = process.env.TOBAN_DEFAULT_GROUP || "共通・初期";
  return (
    store.groupByName(name) ??
    store.groups()[0] ??
    store.insertGroup({ name, description: "ログの取り込みで作った方針グループ" })
  );
}

function looksLikeCsv(text: string): boolean {
  const line = text.split(/\r?\n/, 1)[0] ?? "";
  if (!line.includes(",")) return false;
  return splitCsvLine(line)
    .map(normalizeHeader)
    .includes("title");
}

function looksLikeJsonl(text: string): boolean {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.length > 0 && lines.every((line) => line.startsWith("{") && line.endsWith("}"));
}

function isAlertmanagerEnvelope(value: unknown): boolean {
  return Boolean(value && typeof value === "object" && Array.isArray((value as { alerts?: unknown }).alerts));
}

function isSlackMessage(value: unknown): value is {
  type?: string;
  subtype?: string;
  text: string;
  ts: string;
  thread_ts?: string;
  user?: string;
  bot_id?: string;
} {
  if (!value || typeof value !== "object") return false;
  const row = value as Record<string, unknown>;
  if (typeof row.ts !== "string" || typeof row.text !== "string") return false;
  if (typeof row.title === "string") return false;
  return (
    row.type === "message" ||
    typeof row.user === "string" ||
    typeof row.bot_id === "string" ||
    typeof row.subtype === "string"
  );
}

function slackChannelName(row: Record<string, unknown>): string | null {
  if (typeof row.channel === "string") return row.channel;
  const channel = row.channel;
  if (channel && typeof channel === "object" && "name" in channel) {
    const name = (channel as { name?: unknown }).name;
    if (typeof name === "string") return name;
  }
  return stringValue(row.channel_name);
}

function slackNote(text: string, user: string): Omit<ImportResponse, "at"> | null {
  const marked = text.match(/^(一次対応|こう対応する|こう対応|定石にする|定石|方針|対応|メモ)\s*[:：]\s*([\s\S]+)$/);
  if (!marked) return { author: user, body: text, pin: false };
  const parts = splitAuthor(marked[2].trim(), user);
  return {
    author: parts.author,
    body: parts.body,
    pin: marked[1] === "定石" || marked[1] === "定石にする" || marked[1] === "方針" || marked[1] === "一次対応" || marked[1] === "こう対応する" || marked[1] === "こう対応",
  };
}

function splitAuthor(text: string, fallback: string): { author: string; body: string } {
  const match = text.match(/^([^:：\n]{1,40})\s*[:：]\s*([\s\S]+)$/);
  if (!match) return { author: fallback, body: text };
  return { author: match[1].trim(), body: match[2].trim() };
}

function slackTime(ts: string): string | null {
  const seconds = Number(ts);
  if (!Number.isFinite(seconds)) return null;
  return new Date(seconds * 1000).toISOString();
}

function readTime(value: string): string | null {
  const time = Date.parse(value);
  if (Number.isNaN(time)) return null;
  return new Date(time).toISOString();
}

function normalizeHeader(value: string): string {
  const key = value.trim().toLocaleLowerCase("ja-JP");
  const names: Record<string, string> = {
    channel: "channel",
    room: "channel",
    部屋: "channel",
    title: "title",
    alert: "title",
    alertname: "title",
    name: "title",
    タイトル: "title",
    種類: "title",
    body: "body",
    description: "body",
    本文: "body",
    status: "status",
    状態: "status",
    at: "at",
    time: "at",
    timestamp: "at",
    created_at: "at",
    createdat: "at",
    時刻: "at",
    author: "author",
    user: "author",
    対応者: "author",
    response: "response",
    note: "response",
    対応: "response",
    方針: "response",
    pin: "pin",
    定石: "pin",
    labels: "labels",
    slackts: "slackts",
    slack_ts: "slackts",
    ts: "slackts",
  };
  return names[key] ?? key;
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quoted) {
      if (char === '"') {
        if (line[index + 1] === '"') {
          current += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        current += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      cells.push(current.trim());
      current = "";
    } else {
      current += char;
    }
  }
  cells.push(current.trim());
  return cells;
}

function labelMap(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: Record<string, string> = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === "string" && item.trim()) result[key] = item.trim();
  }
  return result;
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function optionalRecord(record: ImportRecord | null): ImportRecord[] {
  return record ? [record] : [];
}

function pushError(report: ImportReport, message: string) {
  if (report.errors.length < MAX_ERRORS) report.errors.push(message);
}
