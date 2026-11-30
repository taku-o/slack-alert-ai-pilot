import { recordResponse } from "@/lib/engine";
import { TobanError } from "@/lib/errors";
import { parseResponseNote } from "@/lib/response-note";
import { assertDemoWrites, readJson, withStore } from "@/server/http";

export async function POST(request: Request) {
  return withStore(async (store) => {
    assertDemoWrites();
    const body = await readJson(request);
    if (typeof body.eventId !== "string" || typeof body.body !== "string") {
      throw new TobanError("アラートと対応の内容が必要です。");
    }
    const note = parseResponseNote(body.body);
    return recordResponse(store, {
      eventId: body.eventId,
      author: typeof body.author === "string" ? body.author : "",
      body: note.body,
      pin: body.pin === true || note.playbook,
    });
  });
}
