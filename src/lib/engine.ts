import { TobanError } from "./errors";
import { identifyAlert } from "./fingerprint";
import { buildKnowledge } from "./knowledge";
import { renderKnowledge } from "./messages";
import type { Store } from "./store";
import type { AlertStatus, DeskState, Knowledge, RenderedKnowledge } from "./types";

const RECENT_MS = 10 * 60 * 1000;

export type IngestResult = {
  eventId: string;
  kindId: string;
  kindName: string;
  groupName: string;
  channelName: string;
  created: boolean;
  repeatedRecently: boolean;
  knowledge: Knowledge;
  rendered: RenderedKnowledge;
};

export function ingestAlert(
  store: Store,
  input: {
    channelId: string;
    title: string;
    body?: string;
    labels?: Record<string, string>;
    status?: AlertStatus;
    source: string;
    slackTs?: string | null;
    createdAt?: string;
  },
): IngestResult {
  const channel = store.channelById(input.channelId);
  if (!channel) {
    throw new TobanError("部屋が見つかりません。");
  }
  const group = store.groupById(channel.groupId);
  if (!group) {
    throw new TobanError("方針グループが見つかりません。");
  }
  const title = input.title.trim();
  if (!title) {
    throw new TobanError("アラート名が空です。");
  }
  const labels = stringLabels(input.labels);
  let identity;
  try {
    identity = identifyAlert({ title, labels });
  } catch {
    throw new TobanError("アラート名が空です。");
  }
  const existing = store.kindByFingerprint(group.id, identity.fingerprint);
  const kind =
    existing ??
    store.insertKind({
      groupId: group.id,
      fingerprint: identity.fingerprint,
      name: identity.name,
    });
  const event = store.insertEvent({
    kindId: kind.id,
    channelId: channel.id,
    title,
    body: (input.body ?? "").trim(),
    labels,
    status: input.status ?? statusFromTitle(title),
    source: input.source,
    slackTs: input.slackTs,
    createdAt: input.createdAt ? parseTime(input.createdAt) : undefined,
  });
  const kindEvents = store.events().filter((item) => item.kindId === kind.id);
  const repeatedRecently = kindEvents.some(
    (item) =>
      item.id !== event.id &&
      item.channelId === channel.id &&
      Date.now() - Date.parse(item.createdAt) < RECENT_MS,
  );
  const knowledge = knowledgeFor(store, kind.id);
  return {
    eventId: event.id,
    kindId: kind.id,
    kindName: kind.name,
    groupName: group.name,
    channelName: channel.name,
    created: !existing,
    repeatedRecently,
    knowledge,
    rendered: renderKnowledge(knowledge),
  };
}

export function recordResponse(
  store: Store,
  input: { eventId: string; author: string; body: string; pin?: boolean; createdAt?: string },
): { responseId: string; pinned: boolean } {
  const event = store.eventById(input.eventId);
  if (!event) {
    throw new TobanError("アラートが見つかりません。");
  }
  const body = input.body.trim();
  if (!body) {
    throw new TobanError("対応の内容を書いてください。");
  }
  if (body.length > 4000) {
    throw new TobanError("対応は 4000 文字までです。");
  }
  const author = input.author.trim() || "名前なし";
  const response = store.insertResponse({
    kindId: event.kindId,
    eventId: event.id,
    author,
    body,
    createdAt: input.createdAt ? parseTime(input.createdAt) : undefined,
  });
  if (input.pin) {
    store.pin(response.id);
  }
  return { responseId: response.id, pinned: Boolean(input.pin) };
}

export function pinResponse(store: Store, responseId: string): void {
  try {
    store.pin(responseId);
  } catch {
    throw new TobanError("対応メモが見つかりません。");
  }
}

export function registerPlaybook(
  store: Store,
  input: { groupId: string; name: string; author: string; body: string },
): { kindId: string; kindName: string; responseId: string; createdKind: boolean } {
  const group = store.groupById(input.groupId);
  if (!group) {
    throw new TobanError("方針グループが見つかりません。");
  }
  const nameInput = input.name.trim();
  if (!nameInput) {
    throw new TobanError("アラートの種類を書いてください。");
  }
  let identity;
  try {
    identity = identifyAlert({ title: nameInput });
  } catch {
    throw new TobanError("アラートの種類を書いてください。");
  }
  const existing = store.kindByFingerprint(group.id, identity.fingerprint);
  const kind =
    existing ??
    store.insertKind({
      groupId: group.id,
      fingerprint: identity.fingerprint,
      name: identity.name,
    });
  const body = input.body.trim();
  if (!body) {
    throw new TobanError("対応方針を書いてください。");
  }
  if (body.length > 4000) {
    throw new TobanError("対応方針は 4000 文字までです。");
  }
  const response = store.insertResponse({
    kindId: kind.id,
    author: input.author.trim() || "名前なし",
    body,
  });
  store.pin(response.id);
  return {
    kindId: kind.id,
    kindName: kind.name,
    responseId: response.id,
    createdKind: !existing,
  };
}

export function moveChannel(store: Store, channelId: string, groupId: string): void {
  if (!store.channelById(channelId) || !store.groupById(groupId)) {
    throw new TobanError("部屋か方針グループが見つかりません。");
  }
  store.moveChannel(channelId, groupId);
}

export function createGroup(
  store: Store,
  input: { name: string; description?: string },
): { id: string; name: string; created: boolean } {
  const name = input.name.trim();
  if (!name) {
    throw new TobanError("グループ名を書いてください。");
  }
  const existing = store.groupByName(name);
  if (existing) {
    return { id: existing.id, name: existing.name, created: false };
  }
  const group = store.insertGroup({
    name,
    description: input.description?.trim() || "部屋をまたいで定石を共有する",
  });
  return { id: group.id, name: group.name, created: true };
}

export function loadDesk(store: Store): Omit<DeskState, "claudeMode" | "demoWrites"> {
  const groups = store.groups();
  const channels = store.channels();
  const kinds = store.kinds();
  const responses = store.responses();
  const investigations = store.investigations();
  const events = store.events();
  return {
    groups: groups.map((group) => ({
      id: group.id,
      name: group.name,
      description: group.description,
      channels: channels
        .filter((channel) => channel.groupId === group.id)
        .map((channel) => ({
          id: channel.id,
          name: channel.name,
          slackChannelId: channel.slackChannelId,
        })),
      kinds: kinds
        .filter((kind) => kind.groupId === group.id)
        .map((kind) => {
          const kindEvents = events.filter((event) => event.kindId === kind.id);
          const pinned = responses.find(
            (response) => response.kindId === kind.id && response.pinned,
          );
          const notes = responses
            .filter((response) => response.kindId === kind.id)
            .slice(-12)
            .reverse()
            .map((response) => ({
              id: response.id,
              author: response.author,
              body: response.body,
              pinned: response.pinned,
              createdAt: response.createdAt,
            }));
          return {
            id: kind.id,
            name: kind.name,
            count: kindEvents.length,
            guidance: pinned?.body ?? null,
            author: pinned?.author ?? null,
            pinnedAt: pinned?.createdAt ?? null,
            lastAt: kindEvents[0]?.createdAt ?? null,
            notes,
          };
        }),
    })),
    events: events.map((event) => {
      const kind = kinds.find((item) => item.id === event.kindId);
      const channel = channels.find((item) => item.id === event.channelId);
      const group = groups.find((item) => item.id === channel?.groupId);
      const knowledge = kind
        ? knowledgeFor(store, kind.id)
        : {
            status: "first" as const,
            kindName: "不明",
            groupName: group?.name ?? "",
            rooms: [],
          };
      const repeatedRecently = events.some(
        (item) =>
          item.id !== event.id &&
          item.kindId === event.kindId &&
          item.channelId === event.channelId &&
          Math.abs(Date.parse(event.createdAt) - Date.parse(item.createdAt)) < RECENT_MS &&
          Date.parse(item.createdAt) < Date.parse(event.createdAt),
      );
      return {
        id: event.id,
        channelId: event.channelId,
        kindId: event.kindId,
        kindName: kind?.name ?? "不明",
        groupId: group?.id ?? "",
        groupName: group?.name ?? "",
        title: event.title,
        body: event.body,
        status: event.status,
        source: event.source,
        createdAt: event.createdAt,
        repeatedRecently,
        knowledge,
        responses: responses
          .filter((response) => response.eventId === event.id)
          .map((response) => ({
            id: response.id,
            author: response.author,
            body: response.body,
            pinned: response.pinned,
            createdAt: response.createdAt,
          })),
        investigations: investigations
          .filter((item) => item.eventId === event.id)
          .map((item) => ({
            id: item.id,
            mode: item.mode,
            summary: item.summary,
            locations: item.locations,
            proposedFix: item.proposedFix,
            confidence: item.confidence,
            createdAt: item.createdAt,
          })),
      };
    }),
  };
}

export function knowledgeFor(store: Store, kindId: string): Knowledge {
  const kind = store.kindById(kindId);
  if (!kind) {
    throw new TobanError("種類が見つかりません。");
  }
  const group = store.groupById(kind.groupId);
  if (!group) {
    throw new TobanError("方針グループが見つかりません。");
  }
  const rooms = store
    .channels()
    .filter((channel) => channel.groupId === group.id)
    .map((channel) => channel.name);
  const count = store.events().filter((event) => event.kindId === kind.id).length;
  const responses = store.responses().filter((response) => response.kindId === kind.id);
  return buildKnowledge({
    kindName: kind.name,
    groupName: group.name,
    rooms,
    count,
    responses,
  });
}

function stringLabels(labels: Record<string, string> | undefined): Record<string, string> {
  if (!labels) return {};
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(labels)) {
    if (typeof value === "string") result[key] = value;
  }
  return result;
}

function statusFromTitle(title: string): AlertStatus {
  return /\[RESOLVED/i.test(title) || /【復旧】/.test(title) ? "resolved" : "firing";
}

function parseTime(value: string): string {
  const time = Date.parse(value);
  if (Number.isNaN(time)) {
    throw new TobanError("時刻を読めませんでした。");
  }
  return new Date(time).toISOString();
}
