import fs from "node:fs";
import path from "node:path";
import { DatabaseSync, type SqlValue } from "node:sqlite";
import type { AlertStatus, Location } from "./types";
import { nowIso } from "./time";

export type GroupRow = {
  id: string;
  name: string;
  description: string;
  createdAt: string;
};

export type ChannelRow = {
  id: string;
  name: string;
  slackChannelId: string | null;
  groupId: string;
  createdAt: string;
};

export type KindRow = {
  id: string;
  groupId: string;
  fingerprint: string;
  name: string;
  createdAt: string;
};

export type EventRow = {
  id: string;
  kindId: string;
  channelId: string;
  title: string;
  body: string;
  labels: Record<string, string>;
  status: AlertStatus;
  source: string;
  slackTs: string | null;
  createdAt: string;
};

export type ResponseRow = {
  id: string;
  kindId: string;
  eventId: string | null;
  author: string;
  body: string;
  pinned: boolean;
  createdAt: string;
};

export type InvestigationRow = {
  id: string;
  eventId: string;
  mode: string;
  summary: string;
  locations: Location[];
  proposedFix: string;
  confidence: string;
  raw: string;
  createdAt: string;
};

type GroupSql = {
  id: string;
  name: string;
  description: string;
  created_at: string;
};
type ChannelSql = {
  id: string;
  name: string;
  slack_channel_id: string | null;
  group_id: string;
  created_at: string;
};
type KindSql = {
  id: string;
  group_id: string;
  fingerprint: string;
  name: string;
  created_at: string;
};
type EventSql = {
  id: string;
  kind_id: string;
  channel_id: string;
  title: string;
  body: string;
  labels_json: string;
  status: AlertStatus;
  source: string;
  slack_ts: string | null;
  created_at: string;
};
type ResponseSql = {
  id: string;
  kind_id: string;
  event_id: string | null;
  author: string;
  body: string;
  pinned: number;
  created_at: string;
};
type InvestigationSql = {
  id: string;
  event_id: string;
  mode: string;
  summary: string;
  locations_json: string;
  proposed_fix: string;
  confidence: string;
  raw: string;
  created_at: string;
};

const SCHEMA = `
CREATE TABLE IF NOT EXISTS groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS channels (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slack_channel_id TEXT UNIQUE,
  group_id TEXT NOT NULL REFERENCES groups(id),
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS kinds (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups(id),
  fingerprint TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(group_id, fingerprint)
);
CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  kind_id TEXT NOT NULL REFERENCES kinds(id),
  channel_id TEXT NOT NULL REFERENCES channels(id),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  labels_json TEXT NOT NULL,
  status TEXT NOT NULL,
  source TEXT NOT NULL,
  slack_ts TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS responses (
  id TEXT PRIMARY KEY,
  kind_id TEXT NOT NULL REFERENCES kinds(id),
  event_id TEXT REFERENCES events(id),
  author TEXT NOT NULL,
  body TEXT NOT NULL,
  pinned INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS investigations (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id),
  mode TEXT NOT NULL,
  summary TEXT NOT NULL,
  locations_json TEXT NOT NULL,
  proposed_fix TEXT NOT NULL,
  confidence TEXT NOT NULL,
  raw TEXT NOT NULL,
  created_at TEXT NOT NULL
);
`;

function id(): string {
  return crypto.randomUUID();
}

export class Store {
  readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
    db.exec("PRAGMA foreign_keys = ON");
    db.exec(SCHEMA);
  }

  insertGroup(input: {
    id?: string;
    name: string;
    description: string;
    createdAt?: string;
  }): GroupRow {
    const row: GroupSql = {
      id: input.id ?? id(),
      name: input.name,
      description: input.description,
      created_at: input.createdAt ?? nowIso(),
    };
    this.db
      .prepare(
        "INSERT INTO groups (id, name, description, created_at) VALUES (?, ?, ?, ?)",
      )
      .run(row.id, row.name, row.description, row.created_at);
    return mapGroup(row);
  }

  insertChannel(input: {
    id?: string;
    name: string;
    slackChannelId?: string | null;
    groupId: string;
    createdAt?: string;
  }): ChannelRow {
    const row: ChannelSql = {
      id: input.id ?? id(),
      name: input.name,
      slack_channel_id: input.slackChannelId ?? null,
      group_id: input.groupId,
      created_at: input.createdAt ?? nowIso(),
    };
    this.db
      .prepare(
        "INSERT INTO channels (id, name, slack_channel_id, group_id, created_at) VALUES (?, ?, ?, ?, ?)",
      )
      .run(
        row.id,
        row.name,
        row.slack_channel_id,
        row.group_id,
        row.created_at,
      );
    return mapChannel(row);
  }

  insertKind(input: {
    id?: string;
    groupId: string;
    fingerprint: string;
    name: string;
    createdAt?: string;
  }): KindRow {
    const row: KindSql = {
      id: input.id ?? id(),
      group_id: input.groupId,
      fingerprint: input.fingerprint,
      name: input.name,
      created_at: input.createdAt ?? nowIso(),
    };
    this.db
      .prepare(
        "INSERT INTO kinds (id, group_id, fingerprint, name, created_at) VALUES (?, ?, ?, ?, ?)",
      )
      .run(row.id, row.group_id, row.fingerprint, row.name, row.created_at);
    return mapKind(row);
  }

  insertEvent(input: {
    id?: string;
    kindId: string;
    channelId: string;
    title: string;
    body: string;
    labels: Record<string, string>;
    status: AlertStatus;
    source: string;
    slackTs?: string | null;
    createdAt?: string;
  }): EventRow {
    const row: EventSql = {
      id: input.id ?? id(),
      kind_id: input.kindId,
      channel_id: input.channelId,
      title: input.title,
      body: input.body,
      labels_json: JSON.stringify(input.labels),
      status: input.status,
      source: input.source,
      slack_ts: input.slackTs ?? null,
      created_at: input.createdAt ?? nowIso(),
    };
    this.db
      .prepare(
        `INSERT INTO events
          (id, kind_id, channel_id, title, body, labels_json, status, source, slack_ts, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        row.id,
        row.kind_id,
        row.channel_id,
        row.title,
        row.body,
        row.labels_json,
        row.status,
        row.source,
        row.slack_ts,
        row.created_at,
      );
    return mapEvent(row);
  }

  insertResponse(input: {
    id?: string;
    kindId: string;
    eventId?: string | null;
    author: string;
    body: string;
    pinned?: boolean;
    createdAt?: string;
  }): ResponseRow {
    const row: ResponseSql = {
      id: input.id ?? id(),
      kind_id: input.kindId,
      event_id: input.eventId ?? null,
      author: input.author,
      body: input.body,
      pinned: input.pinned ? 1 : 0,
      created_at: input.createdAt ?? nowIso(),
    };
    this.db
      .prepare(
        `INSERT INTO responses (id, kind_id, event_id, author, body, pinned, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        row.id,
        row.kind_id,
        row.event_id,
        row.author,
        row.body,
        row.pinned,
        row.created_at,
      );
    return mapResponse(row);
  }

  insertInvestigation(input: {
    eventId: string;
    mode: string;
    summary: string;
    locations: Location[];
    proposedFix: string;
    confidence: string;
    raw: string;
  }): InvestigationRow {
    const row: InvestigationSql = {
      id: id(),
      event_id: input.eventId,
      mode: input.mode,
      summary: input.summary,
      locations_json: JSON.stringify(input.locations),
      proposed_fix: input.proposedFix,
      confidence: input.confidence,
      raw: input.raw,
      created_at: nowIso(),
    };
    this.db
      .prepare(
        `INSERT INTO investigations
          (id, event_id, mode, summary, locations_json, proposed_fix, confidence, raw, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        row.id,
        row.event_id,
        row.mode,
        row.summary,
        row.locations_json,
        row.proposed_fix,
        row.confidence,
        row.raw,
        row.created_at,
      );
    return mapInvestigation(row);
  }

  pin(responseId: string): ResponseRow {
    const current = this.responseById(responseId);
    if (!current) {
      throw new Error("対応メモがありません。");
    }
    this.db.exec("BEGIN");
    try {
      this.db
        .prepare("UPDATE responses SET pinned = 0 WHERE kind_id = ?")
        .run(current.kindId);
      this.db
        .prepare("UPDATE responses SET pinned = 1 WHERE id = ?")
        .run(responseId);
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
    return { ...current, pinned: true };
  }

  setSlackTs(eventId: string, slackTs: string): void {
    this.db.prepare("UPDATE events SET slack_ts = ? WHERE id = ?").run(slackTs, eventId);
  }

  moveChannel(channelId: string, groupId: string): void {
    this.db.prepare("UPDATE channels SET group_id = ? WHERE id = ?").run(groupId, channelId);
  }

  clearAll(): void {
    this.db.exec("BEGIN");
    try {
      this.db.exec("DELETE FROM investigations");
      this.db.exec("DELETE FROM responses");
      this.db.exec("DELETE FROM events");
      this.db.exec("DELETE FROM kinds");
      this.db.exec("DELETE FROM channels");
      this.db.exec("DELETE FROM groups");
      this.db.exec("COMMIT");
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  groupById(id: string): GroupRow | undefined {
    return mapMaybe(this.one<GroupSql>("SELECT * FROM groups WHERE id = ?", id), mapGroup);
  }

  groupByName(name: string): GroupRow | undefined {
    return mapMaybe(
      this.one<GroupSql>("SELECT * FROM groups WHERE name = ?", name),
      mapGroup,
    );
  }

  channelById(id: string): ChannelRow | undefined {
    return mapMaybe(
      this.one<ChannelSql>("SELECT * FROM channels WHERE id = ?", id),
      mapChannel,
    );
  }

  channelBySlackId(slackChannelId: string): ChannelRow | undefined {
    return mapMaybe(
      this.one<ChannelSql>(
        "SELECT * FROM channels WHERE slack_channel_id = ?",
        slackChannelId,
      ),
      mapChannel,
    );
  }

  channelByName(name: string): ChannelRow | undefined {
    return mapMaybe(
      this.one<ChannelSql>("SELECT * FROM channels WHERE name = ?", name),
      mapChannel,
    );
  }

  kindById(id: string): KindRow | undefined {
    return mapMaybe(this.one<KindSql>("SELECT * FROM kinds WHERE id = ?", id), mapKind);
  }

  kindByFingerprint(groupId: string, fingerprint: string): KindRow | undefined {
    return mapMaybe(
      this.one<KindSql>(
        "SELECT * FROM kinds WHERE group_id = ? AND fingerprint = ?",
        groupId,
        fingerprint,
      ),
      mapKind,
    );
  }

  eventById(id: string): EventRow | undefined {
    return mapMaybe(this.one<EventSql>("SELECT * FROM events WHERE id = ?", id), mapEvent);
  }

  eventByChannelSlackTs(channelId: string, slackTs: string): EventRow | undefined {
    return mapMaybe(
      this.one<EventSql>(
        "SELECT * FROM events WHERE channel_id = ? AND slack_ts = ?",
        channelId,
        slackTs,
      ),
      mapEvent,
    );
  }

  eventByStamp(channelId: string, title: string, createdAt: string): EventRow | undefined {
    return mapMaybe(
      this.one<EventSql>(
        "SELECT * FROM events WHERE channel_id = ? AND title = ? AND created_at = ?",
        channelId,
        title,
        createdAt,
      ),
      mapEvent,
    );
  }

  eventByThread(slackChannelId: string, threadTs: string): EventRow | undefined {
    return mapMaybe(
      this.one<EventSql>(
        `SELECT events.* FROM events
         JOIN channels ON channels.id = events.channel_id
         WHERE channels.slack_channel_id = ? AND events.slack_ts = ?`,
        slackChannelId,
        threadTs,
      ),
      mapEvent,
    );
  }

  responseById(id: string): ResponseRow | undefined {
    return mapMaybe(
      this.one<ResponseSql>("SELECT * FROM responses WHERE id = ?", id),
      mapResponse,
    );
  }

  groups(): GroupRow[] {
    return this.all<GroupSql>("SELECT * FROM groups ORDER BY created_at").map(mapGroup);
  }

  channels(): ChannelRow[] {
    return this.all<ChannelSql>("SELECT * FROM channels ORDER BY created_at").map(mapChannel);
  }

  kinds(): KindRow[] {
    return this.all<KindSql>("SELECT * FROM kinds ORDER BY created_at").map(mapKind);
  }

  events(): EventRow[] {
    return this
      .all<EventSql>("SELECT * FROM events ORDER BY created_at DESC")
      .map(mapEvent);
  }

  responses(): ResponseRow[] {
    return this
      .all<ResponseSql>("SELECT * FROM responses ORDER BY created_at")
      .map(mapResponse);
  }

  investigations(): InvestigationRow[] {
    return this
      .all<InvestigationSql>("SELECT * FROM investigations ORDER BY created_at")
      .map(mapInvestigation);
  }

  private one<T>(sql: string, ...params: SqlValue[]): T | undefined {
    return this.db.prepare(sql).get(...params) as T | undefined;
  }

  private all<T>(sql: string, ...params: SqlValue[]): T[] {
    return this.db.prepare(sql).all(...params) as T[];
  }
}

function mapMaybe<T, R>(value: T | undefined, map: (value: T) => R): R | undefined {
  return value ? map(value) : undefined;
}

function mapGroup(row: GroupSql): GroupRow {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    createdAt: row.created_at,
  };
}

function mapChannel(row: ChannelSql): ChannelRow {
  return {
    id: row.id,
    name: row.name,
    slackChannelId: row.slack_channel_id,
    groupId: row.group_id,
    createdAt: row.created_at,
  };
}

function mapKind(row: KindSql): KindRow {
  return {
    id: row.id,
    groupId: row.group_id,
    fingerprint: row.fingerprint,
    name: row.name,
    createdAt: row.created_at,
  };
}

function mapEvent(row: EventSql): EventRow {
  return {
    id: row.id,
    kindId: row.kind_id,
    channelId: row.channel_id,
    title: row.title,
    body: row.body,
    labels: JSON.parse(row.labels_json) as Record<string, string>,
    status: row.status,
    source: row.source,
    slackTs: row.slack_ts,
    createdAt: row.created_at,
  };
}

function mapResponse(row: ResponseSql): ResponseRow {
  return {
    id: row.id,
    kindId: row.kind_id,
    eventId: row.event_id,
    author: row.author,
    body: row.body,
    pinned: row.pinned === 1,
    createdAt: row.created_at,
  };
}

function mapInvestigation(row: InvestigationSql): InvestigationRow {
  return {
    id: row.id,
    eventId: row.event_id,
    mode: row.mode,
    summary: row.summary,
    locations: JSON.parse(row.locations_json) as Location[],
    proposedFix: row.proposed_fix,
    confidence: row.confidence,
    raw: row.raw,
    createdAt: row.created_at,
  };
}

const globalStore = globalThis as unknown as { tobanStore?: Store };

export function databasePath(): string {
  return process.env.TOBAN_DB || path.join(process.cwd(), "data", "toban.db");
}

export function getStore(): Store {
  if (!globalStore.tobanStore) {
    const file = databasePath();
    if (file !== ":memory:") {
      fs.mkdirSync(path.dirname(file), { recursive: true });
    }
    const db = new DatabaseSync(file);
    if (file !== ":memory:") {
      db.exec("PRAGMA journal_mode = WAL");
    }
    globalStore.tobanStore = new Store(db);
  }
  return globalStore.tobanStore;
}
