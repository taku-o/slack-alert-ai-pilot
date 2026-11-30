import { ingestAlert } from "@/lib/engine";
import { TobanError } from "@/lib/errors";
import type { AlertStatus } from "@/lib/types";
import { assertDemoWrites, readJson, withStore } from "@/server/http";

export async function POST(request: Request) {
  return withStore(async (store) => {
    assertDemoWrites();
    const body = await readJson(request);
    const channelId = typeof body.channelId === "string" ? body.channelId : "";
    const title = typeof body.title === "string" ? body.title : "";
    if (!channelId || !title) {
      throw new TobanError("部屋とアラート名が必要です。");
    }
    const labels = labelMap(body.labels);
    const status: AlertStatus | undefined =
      body.status === "resolved" || body.status === "firing" ? body.status : undefined;
    return ingestAlert(store, {
      channelId,
      title,
      body: typeof body.body === "string" ? body.body : "",
      labels,
      status,
      source: "画面",
    });
  });
}

function labelMap(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: Record<string, string> = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === "string") result[key] = item;
  }
  return result;
}
