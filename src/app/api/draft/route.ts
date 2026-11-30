import fs from "node:fs";
import path from "node:path";
import { prHandoff } from "@/lib/claude";
import { knowledgeFor } from "@/lib/engine";
import { TobanError } from "@/lib/errors";
import { assertDemoWrites, readJson, withStore } from "@/server/http";

export async function POST(request: Request) {
  return withStore(async (store) => {
    assertDemoWrites();
    const body = await readJson(request);
    if (typeof body.eventId !== "string") {
      throw new TobanError("下書きにするアラートを指定してください。");
    }
    const event = store.eventById(body.eventId);
    if (!event) throw new TobanError("アラートが見つかりません。");
    const kind = store.kindById(event.kindId);
    if (!kind) throw new TobanError("種類が見つかりません。");
    const knowledge = knowledgeFor(store, kind.id);
    const latest = store
      .investigations()
      .filter((item) => item.eventId === event.id)
      .at(-1);
    const markdown = prHandoff({
      kindName: kind.name,
      title: event.title,
      body: event.body,
      guidance: knowledge.status === "known" ? knowledge.guidance : null,
      investigation: latest
        ? {
            mode: latest.mode === "cli" ? "cli" : "mock",
            summary: latest.summary,
            locations: latest.locations,
            proposedFix: latest.proposedFix,
            confidence:
              latest.confidence === "high" || latest.confidence === "medium"
                ? latest.confidence
                : "low",
            raw: latest.raw,
          }
        : null,
    });
    let file: string | null = null;
    try {
      const dir = path.join(process.cwd(), "data", "drafts");
      fs.mkdirSync(dir, { recursive: true });
      file = path.join(dir, `${event.id}.md`);
      fs.writeFileSync(file, markdown, "utf8");
    } catch {
      file = null;
    }
    return { markdown, file };
  });
}
