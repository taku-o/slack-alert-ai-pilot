const FORMAT = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function formatJst(iso: string): string {
  return `${FORMAT.format(new Date(iso))}（日本時間）`;
}

export function nowIso(): string {
  return new Date().toISOString();
}
