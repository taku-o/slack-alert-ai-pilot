import { investigateAlert } from "@/lib/claude";
import { knowledgeFor } from "@/lib/engine";
import { TobanError } from "@/lib/errors";
import { assertDemoWrites, readJson, withStore } from "@/server/http";

export async function POST(request: Request) {
  return withStore(async (store) => {
    assertDemoWrites();
    const body = await readJson(request);
    if (typeof body.eventId !== "string") {
      throw new TobanError("調べるアラートを指定してください。");
    }
    const event = store.eventById(body.eventId);
    if (!event) throw new TobanError("アラートが見つかりません。");
    const kind = store.kindById(event.kindId);
    if (!kind) throw new TobanError("種類が見つかりません。");
    const knowledge = knowledgeFor(store, kind.id);
    const investigation = await investigateAlert({
      title: event.title,
      body: event.body,
      kindName: kind.name,
      guidance: knowledge.status === "known" ? knowledge.guidance : null,
    });
    const saved = store.insertInvestigation({
      eventId: event.id,
      mode: investigation.mode,
      summary: investigation.summary,
      locations: investigation.locations,
      proposedFix: investigation.proposedFix,
      confidence: investigation.confidence,
      raw: investigation.raw,
    });
    return saved;
  });
}
