import { TobanError } from "./errors";
import type { AlertStatus } from "./types";

export type IncomingAlert = {
  channelRef: string;
  title: string;
  body: string;
  labels: Record<string, string>;
  status: AlertStatus;
  slackTs: string | null;
};

export function parseIngest(body: unknown, queryChannel: string | null): IncomingAlert[] {
  if (!body || typeof body !== "object") {
    throw new TobanError("JSON ではありません。");
  }
  const record = body as Record<string, unknown>;
  if (Array.isArray(record.alerts)) {
    return record.alerts.map((alert) => parseAlertmanager(alert, queryChannel, record));
  }
  const channelRef = stringValue(record.channelId) || stringValue(record.channel) || queryChannel;
  const title = stringValue(record.title);
  if (!channelRef || !title) {
    throw new TobanError("channel と title が必要です。");
  }
  return [
    {
      channelRef,
      title,
      body: stringValue(record.body) ?? "",
      labels: labelMap(record.labels),
      status: record.status === "resolved" ? "resolved" : "firing",
      slackTs: stringValue(record.slackTs) || stringValue(record.thread_ts),
    },
  ];
}

function parseAlertmanager(
  alert: unknown,
  queryChannel: string | null,
  envelope: Record<string, unknown>,
): IncomingAlert {
  if (!alert || typeof alert !== "object") {
    throw new TobanError("Alertmanager の alerts が壊れています。");
  }
  const row = alert as Record<string, unknown>;
  const labels = labelMap(row.labels);
  const annotations = labelMap(row.annotations);
  const channelRef =
    labels.channel ||
    labels.slack_channel ||
    stringValue(envelope.channel) ||
    queryChannel;
  const title = labels.alertname || annotations.summary;
  if (!channelRef || !title) {
    throw new TobanError(
      "Alertmanager の受信には channel（クエリ、ラベル channel、または slack_channel）と alertname が必要です。",
    );
  }
  const status = row.status === "resolved" || envelope.status === "resolved" ? "resolved" : "firing";
  return {
    channelRef,
    title: status === "resolved" ? `[RESOLVED] ${title}` : `[FIRING:1] ${title}`,
    body: annotations.description || annotations.summary || "",
    labels,
    status,
    slackTs: labels.slack_ts || stringValue(row.slackTs) || stringValue(row.thread_ts),
  };
}

function labelMap(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: Record<string, string> = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === "string") result[key] = item;
  }
  return result;
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}
