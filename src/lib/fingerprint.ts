export type AlertIdentity = {
  name: string;
  fingerprint: string;
};

const UUID =
  /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const IP = /\b\d{1,3}(?:\.\d{1,3}){3}\b/g;
const ISO_TIME = /\d{4}-\d{2}-\d{2}[tT ]\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?/g;
const LONG_HEX = /\b[a-f0-9]{8,}\b/gi;

export function identifyAlert(input: {
  title: string;
  labels?: Record<string, string>;
}): AlertIdentity {
  const labels = input.labels ?? {};
  const raw =
    labels.toban_kind?.trim() ||
    labels.alertname?.trim() ||
    labels.alert?.trim() ||
    extractName(input.title);
  const name = tidy(raw);
  if (!name) {
    throw new Error("アラート名が空です。");
  }
  return { name, fingerprint: normalizeFingerprint(name) };
}

export function extractName(title: string): string {
  let text = title.trim();
  text = text.replace(/^\[(?:FIRING|RESOLVED)(?::\d+)?\]\s*/i, "");
  text = text.replace(/^【[^】]{1,16}】\s*/, "");
  text = text.replace(/^(?:alert|アラート)\s*[:：]\s*/i, "");
  text = text.replace(/\s*\([^)]*\)\s*$/, "");
  text = text.replace(/\s+on\s+.+$/i, "");
  return text.trim();
}

export function looksLikeAlert(text: string): boolean {
  const value = text.trim();
  if (!value) return false;
  return (
    /\[(?:FIRING|RESOLVED)(?::\d+)?\]/i.test(value) ||
    /alertname\s*[=:]/i.test(value) ||
    /^(?:alert|アラート)\s*[:：]/i.test(value) ||
    /^【(?:発火|障害|復旧|アラート|警告)】/.test(value)
  );
}

function tidy(value: string): string {
  return value.replace(UUID, " ").replace(ISO_TIME, " ").replace(IP, " ").replace(LONG_HEX, " ").replace(/\s+/g, " ").trim();
}

function normalizeFingerprint(name: string): string {
  return name.toLocaleLowerCase("ja-JP").replace(/[^\p{L}\p{N}]+/gu, "");
}
