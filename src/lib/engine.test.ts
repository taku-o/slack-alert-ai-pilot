import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { ingestAlert, pinResponse, recordResponse } from "./engine";
import { parseResponseNote } from "./response-note";
import { identifyAlert } from "./fingerprint";
import { parseIngest } from "./ingest";
import { classifySlackMessage } from "./slack-classify";
import { seedDemo } from "./seed";
import { Store } from "./store";

function emptyStore(): Store {
  return new Store(new DatabaseSync(":memory:"));
}

function desk(): { store: Store; shared: string; billing: string; roomA: string; roomB: string; roomD: string } {
  const store = emptyStore();
  const shared = store.insertGroup({ name: "共通・初期", description: "共有" }).id;
  const billing = store.insertGroup({ name: "課金", description: "別" }).id;
  const roomA = store.insertChannel({ name: "部屋A", groupId: shared }).id;
  const roomB = store.insertChannel({ name: "部屋B", groupId: shared }).id;
  const roomD = store.insertChannel({ name: "部屋D", groupId: billing }).id;
  return { store, shared, billing, roomA, roomB, roomD };
}

test("pod 名や IP が違っても種類はアラート名で揃う", () => {
  const first = identifyAlert({
    title: "[FIRING:2] PodCrashLooping (api)",
    labels: { alertname: "PodCrashLooping", pod: "api-7d9c8b4f-xk2lm", service: "api" },
  });
  const second = identifyAlert({
    title: "[FIRING:1] PodCrashLooping on 10.1.2.3",
    labels: { alertname: "PodCrashLooping", pod: "api-aaaaaa-bbbbb" },
  });
  assert.equal(first.fingerprint, second.fingerprint);
  assert.equal(first.name, "PodCrashLooping");
});

test("日本語の発火表記と、別の種類は分かれる", () => {
  const pay = identifyAlert({ title: "【発火】決済拒否率上昇" });
  const disk = identifyAlert({ title: "[FIRING:1] DiskAlmostFull on 10.0.0.8" });
  const diskOther = identifyAlert({ title: "[FIRING:1] DiskAlmostFull on 10.0.0.9" });
  assert.equal(pay.name, "決済拒否率上昇");
  assert.equal(disk.fingerprint, diskOther.fingerprint);
  assert.notEqual(pay.fingerprint, disk.fingerprint);
});

test("定石は同じ方針グループの部屋にだけ案内する", () => {
  const { store, roomA, roomB, roomD } = desk();
  const first = ingestAlert(store, {
    channelId: roomA,
    title: "[FIRING:1] PodCrashLooping (api)",
    labels: { alertname: "PodCrashLooping", pod: "api-old" },
    source: "test",
  });
  assert.equal(first.knowledge.status, "first");

  const noted = recordResponse(store, {
    eventId: first.eventId,
    author: "佐藤",
    body: "直前のデプロイを戻す。",
    pin: true,
  });
  assert.equal(noted.pinned, true);

  const second = ingestAlert(store, {
    channelId: roomB,
    title: "[FIRING:1] PodCrashLooping (api)",
    labels: { alertname: "PodCrashLooping", pod: "api-new" },
    source: "test",
  });
  assert.equal(second.created, false);
  assert.equal(second.knowledge.status, "known");
  if (second.knowledge.status === "known") {
    assert.equal(second.knowledge.guidance, "直前のデプロイを戻す。");
    assert.ok(second.knowledge.rooms.includes("部屋A"));
    assert.ok(second.knowledge.rooms.includes("部屋B"));
  }
  assert.match(second.rendered.title, /一次対応があります/);
  assert.match(second.rendered.paragraphs.join("\n"), /このようにしてください/);

  const otherGroup = ingestAlert(store, {
    channelId: roomD,
    title: "[FIRING:1] PodCrashLooping (api)",
    labels: { alertname: "PodCrashLooping" },
    source: "test",
  });
  assert.equal(otherGroup.knowledge.status, "first");
  assert.equal(otherGroup.groupName, "課金");
});

test("定石にしていないメモは手順として案内しない", () => {
  const { store, roomA } = desk();
  const first = ingestAlert(store, {
    channelId: roomA,
    title: "アラート: DiskAlmostFull",
    source: "test",
  });
  recordResponse(store, {
    eventId: first.eventId,
    author: "田中",
    body: "まだ様子見。",
  });
  const second = ingestAlert(store, {
    channelId: roomA,
    title: "アラート: DiskAlmostFull",
    source: "test",
  });
  assert.equal(second.knowledge.status, "unpinned");
  assert.equal(second.repeatedRecently, true);
  if (second.knowledge.status === "unpinned") {
    assert.equal(second.knowledge.previous?.body, "まだ様子見。");
  }
  assert.match(second.rendered.paragraphs.join("\n"), /前回はこう対応しました/);
  assert.doesNotMatch(second.rendered.paragraphs.join("\n"), /このようにしてください/);
});

test("定石は新しいものに入れ替わる", () => {
  const { store, roomA } = desk();
  const event = ingestAlert(store, {
    channelId: roomA,
    title: "アラート: QueueLag",
    source: "test",
  });
  const older = recordResponse(store, {
    eventId: event.eventId,
    author: "佐藤",
    body: "古い手順",
    pin: true,
  });
  const newer = recordResponse(store, {
    eventId: event.eventId,
    author: "林",
    body: "新しい手順",
  });
  pinResponse(store, newer.responseId);
  const again = ingestAlert(store, {
    channelId: roomA,
    title: "アラート: QueueLag",
    source: "test",
  });
  assert.equal(again.knowledge.status, "known");
  if (again.knowledge.status === "known") {
    assert.equal(again.knowledge.guidance, "新しい手順");
    assert.equal(again.knowledge.author, "林");
  }
  assert.equal(store.responseById(older.responseId)?.pinned, false);
});

test("一次対応の書き込みは次回の手順になり、普通の返信は前回の対応になる", () => {
  const { store, roomA } = desk();
  const first = ingestAlert(store, {
    channelId: roomA,
    title: "アラート: QueueLag",
    source: "test",
  });
  const action = parseResponseNote("ワーカーを一時的に増やして様子を見た");
  recordResponse(store, {
    eventId: first.eventId,
    author: "佐藤",
    body: action.body,
    pin: action.playbook,
  });
  const playbook = parseResponseNote("一次対応: 待ちが 1000 を超えたらワーカーを増やす");
  assert.equal(playbook.playbook, true);
  recordResponse(store, {
    eventId: first.eventId,
    author: "佐藤",
    body: playbook.body,
    pin: playbook.playbook,
  });
  const again = ingestAlert(store, {
    channelId: roomA,
    title: "アラート: QueueLag",
    source: "test",
  });
  assert.equal(again.knowledge.status, "known");
  if (again.knowledge.status === "known") {
    assert.equal(again.knowledge.guidance, "待ちが 1000 を超えたらワーカーを増やす");
    assert.equal(again.knowledge.previous?.body, "ワーカーを一時的に増やして様子を見た");
  }
  assert.match(again.rendered.paragraphs.join("\n"), /前回はこう対応しました/);
  assert.equal(parseResponseNote("こう対応する ログを退避する").body, "ログを退避する");
  assert.equal(parseResponseNote("お昼どうする？").playbook, false);
});

test("見本の定石は identify した種類と一致する", () => {
  const store = emptyStore();
  seedDemo(store);
  const crash = store.kindById("kind-crash");
  const card = store.kindById("kind-card");
  assert.ok(crash);
  assert.ok(card);
  assert.equal(crash?.fingerprint, identifyAlert({ title: "[FIRING:1] PodCrashLooping (api)" }).fingerprint);
  assert.equal(card?.fingerprint, identifyAlert({ title: "【発火】決済拒否率上昇" }).fingerprint);
});

test("Alertmanager の webhook を部屋名つきで読む", () => {
  const alerts = parseIngest(
    {
      status: "firing",
      alerts: [
        {
          status: "firing",
          labels: { alertname: "PodCrashLooping", channel: "部屋A", pod: "api-1" },
          annotations: { description: "再起動中" },
        },
      ],
    },
    null,
  );
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].channelRef, "部屋A");
  assert.equal(alerts[0].labels.alertname, "PodCrashLooping");
  assert.equal(alerts[0].status, "firing");
});

test("Slack の投稿をアラート、対応、雑談に分ける", () => {
  const alert = classifySlackMessage({
    channel: "C1",
    ts: "1",
    text: "[FIRING:1] PodCrashLooping",
    botId: "BALERT",
    ownBotId: "BOWN",
  });
  assert.equal(alert.type, "alert");

  const reply = classifySlackMessage({
    channel: "C1",
    ts: "2",
    threadTs: "1",
    text: "デプロイを戻した",
    user: "U1",
    ownUserId: "UBOT",
  });
  assert.equal(reply.type, "reply");

  const chatter = classifySlackMessage({
    channel: "C1",
    ts: "3",
    text: "お昼どうする？",
    user: "U1",
  });
  assert.equal(chatter.type, "ignore");

  const self = classifySlackMessage({
    channel: "C1",
    ts: "4",
    text: "[FIRING:1] PodCrashLooping",
    botId: "BOWN",
    ownBotId: "BOWN",
  });
  assert.equal(self.type, "ignore");
});
