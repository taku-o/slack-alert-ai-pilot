import type { Store } from "./store";

export function seedDemo(store: Store): void {
  if (store.groups().length > 0) return;
  const shared = store.insertGroup({
    id: "group-shared",
    name: "共通・初期",
    description: "部屋A・B・Cは、最初は同じ定石を使う。",
    createdAt: "2026-11-01T00:00:00.000Z",
  });
  const billing = store.insertGroup({
    id: "group-billing",
    name: "課金",
    description: "決済だけ、共通グループとは別の対応にする。",
    createdAt: "2026-11-01T00:00:00.000Z",
  });
  const roomA = store.insertChannel({
    id: "room-a",
    name: "部屋A",
    slackChannelId: null,
    groupId: shared.id,
    createdAt: "2026-11-01T00:00:00.000Z",
  });
  store.insertChannel({
    id: "room-b",
    name: "部屋B",
    slackChannelId: null,
    groupId: shared.id,
    createdAt: "2026-11-01T00:00:00.000Z",
  });
  store.insertChannel({
    id: "room-c",
    name: "部屋C",
    slackChannelId: null,
    groupId: shared.id,
    createdAt: "2026-11-01T00:00:00.000Z",
  });
  const roomD = store.insertChannel({
    id: "room-d",
    name: "部屋D 課金",
    slackChannelId: null,
    groupId: billing.id,
    createdAt: "2026-11-01T00:00:00.000Z",
  });

  const crash = store.insertKind({
    id: "kind-crash",
    groupId: shared.id,
    fingerprint: "podcrashlooping",
    name: "PodCrashLooping",
    createdAt: "2026-11-29T09:04:00.000Z",
  });
  store.insertEvent({
    id: "event-crash",
    kindId: crash.id,
    channelId: roomA.id,
    title: "[FIRING:1] PodCrashLooping (api)",
    body: "api-7d9c8b4f-xk2lm が再起動を繰り返した。",
    labels: { alertname: "PodCrashLooping", service: "api", pod: "api-7d9c8b4f-xk2lm" },
    status: "firing",
    source: "見本",
    createdAt: "2026-11-29T09:04:00.000Z",
  });
  store.insertResponse({
    id: "response-crash",
    kindId: crash.id,
    eventId: "event-crash",
    author: "佐藤",
    body: "直前のデプロイを戻す。ログが OOMKilled なら、戻したあとにメモリ上限を見てから出し直す。",
    pinned: true,
    createdAt: "2026-11-29T09:16:00.000Z",
  });

  const card = store.insertKind({
    id: "kind-card",
    groupId: billing.id,
    fingerprint: "決済拒否率上昇",
    name: "決済拒否率上昇",
    createdAt: "2026-11-28T01:12:00.000Z",
  });
  store.insertEvent({
    id: "event-card",
    kindId: card.id,
    channelId: roomD.id,
    title: "【発火】決済拒否率上昇",
    body: "直近15分の拒否率が 9% だった。",
    labels: { alertname: "決済拒否率上昇", service: "checkout" },
    status: "firing",
    source: "見本",
    createdAt: "2026-11-28T01:12:00.000Z",
  });
  store.insertResponse({
    id: "response-card",
    kindId: card.id,
    eventId: "event-card",
    author: "林",
    body: "決済代行のステータスページを見る。先方の障害なら告知だけする。自社起因なら checkout の直近コミットを疑う。",
    pinned: true,
    createdAt: "2026-11-28T01:30:00.000Z",
  });
}

export function resetDemo(store: Store): void {
  store.clearAll();
  seedDemo(store);
}
