import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { ingestAlert } from "./engine";
import { importAlertLog } from "./import-log";
import { SAMPLE_ALERT_LOG } from "./sample-log";
import { Store } from "./store";

function emptyStore(): Store {
  return new Store(new DatabaseSync(":memory:"));
}

test("テキストの過去ログは種類と定石になり、同じ時刻は二度入れない", () => {
  const store = emptyStore();
  const first = importAlertLog(store, { text: SAMPLE_ALERT_LOG });
  assert.equal(first.format, "text");
  assert.equal(first.alerts, 2);
  assert.equal(first.responses, 2);
  assert.equal(first.channelsCreated, 1);

  const room = store.channelByName("部屋C");
  assert.ok(room);
  const disk = ingestAlert(store, {
    channelId: room.id,
    title: "[FIRING:1] DiskAlmostFull on 10.9.9.9",
    source: "test",
  });
  assert.equal(disk.knowledge.status, "known");
  if (disk.knowledge.status === "known") {
    assert.equal(disk.knowledge.guidance, "古いログを退避してからローテートする");
  }
  const certificate = store.kinds().find((kind) => kind.name === "CertificateExpiring");
  assert.ok(certificate);
  assert.equal(store.responses().some((response) => response.kindId === certificate.id && response.pinned), false);

  const again = importAlertLog(store, { text: SAMPLE_ALERT_LOG });
  assert.equal(again.alerts, 0);
  assert.equal(again.skipped, 2);
});

test("JSON の対応は方針グループをまたいで共有しない", () => {
  const store = emptyStore();
  const shared = store.insertGroup({ name: "共通・初期", description: "" });
  const billing = store.insertGroup({ name: "課金", description: "" });
  store.insertChannel({ name: "部屋A", groupId: shared.id });
  store.insertChannel({ name: "部屋D", groupId: billing.id });
  const report = importAlertLog(store, {
    text: JSON.stringify([
      {
        channel: "部屋A",
        title: "[FIRING:1] PodCrashLooping (api)",
        at: "2026-11-12T01:00:00Z",
        responses: [{ author: "佐藤", body: "直前のデプロイを戻す。", pin: true }],
      },
    ]),
  });
  assert.equal(report.format, "json");
  assert.equal(report.newKinds, 1);
  const other = ingestAlert(store, {
    channelId: store.channelByName("部屋D")!.id,
    title: "[FIRING:1] PodCrashLooping (api)",
    labels: { alertname: "PodCrashLooping" },
    source: "test",
  });
  assert.equal(other.knowledge.status, "first");
});

test("CSV と Alertmanager と Slack の書き出しを読む", () => {
  const store = emptyStore();
  const group = store.insertGroup({ name: "共通・初期", description: "" });
  const room = store.insertChannel({ name: "部屋A", slackChannelId: "C0123456789", groupId: group.id });
  const csv = importAlertLog(store, {
    text: "channel,title,body,at,author,response,pin\n部屋A,[FIRING:1] QueueLag,遅れ,2026-11-18T04:00:00Z,佐藤,ワーカーを増やす,定石\n",
  });
  assert.equal(csv.format, "csv");
  assert.equal(csv.responses, 1);

  const manager = importAlertLog(store, {
    text: JSON.stringify({
      status: "firing",
      channel: "部屋A",
      alerts: [
        {
          status: "firing",
          labels: { alertname: "DiskAlmostFull", slack_ts: "1700000000.000100" },
          annotations: { description: "使用率 91%" },
          startsAt: "2026-11-19T00:00:00Z",
        },
      ],
    }),
  });
  assert.equal(manager.format, "alertmanager");
  assert.equal(store.eventByChannelSlackTs(room.id, "1700000000.000100")?.body, "使用率 91%");

  const slack = importAlertLog(store, {
    channel: "部屋A",
    text: JSON.stringify([
      { type: "message", user: "U1", ts: "1700001000.000100", text: "お昼どうする？" },
      { type: "message", bot_id: "BALERT", ts: "1700001001.000100", text: "[FIRING:1] PodCrashLooping (api)" },
      {
        type: "message",
        user: "U2",
        ts: "1700001002.000100",
        thread_ts: "1700001001.000100",
        text: "定石: 佐藤: 直前のデプロイを戻す",
      },
      {
        type: "message",
        bot_id: "BOWN",
        ts: "1700001003.000100",
        thread_ts: "1700001001.000100",
        text: "この種類は知っています",
      },
    ]),
  });
  assert.equal(slack.format, "slack");
  assert.equal(slack.alerts, 1);
  assert.equal(slack.responses, 1);
  const known = ingestAlert(store, {
    channelId: room.id,
    title: "[FIRING:1] PodCrashLooping (worker)",
    labels: { alertname: "PodCrashLooping" },
    source: "test",
  });
  assert.equal(known.knowledge.status, "known");
  if (known.knowledge.status === "known") {
    assert.equal(known.knowledge.guidance, "直前のデプロイを戻す");
    assert.equal(known.knowledge.author, "佐藤");
  }
});

test("方針はアラートより先に登録でき、次のスレッド案内に使う", async () => {
  const { registerPlaybook } = await import("./engine");
  const store = emptyStore();
  const group = store.insertGroup({ name: "共通・初期", description: "" });
  const room = store.insertChannel({ name: "部屋B", groupId: group.id });
  const saved = registerPlaybook(store, {
    groupId: group.id,
    name: "[FIRING:1] CertificateExpiring (ingress)",
    author: "林",
    body: "更新手順のページを開いて、期限の 7 日前なら当番に回す。",
  });
  assert.equal(saved.createdKind, true);
  assert.equal(saved.kindName, "CertificateExpiring");
  const alert = ingestAlert(store, {
    channelId: room.id,
    title: "アラート: CertificateExpiring",
    source: "test",
  });
  assert.equal(alert.created, false);
  assert.equal(alert.knowledge.status, "known");
  if (alert.knowledge.status === "known") {
    assert.match(alert.rendered.paragraphs[1], /更新手順/);
  }
});
