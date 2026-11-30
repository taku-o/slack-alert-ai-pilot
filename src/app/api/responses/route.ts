import { recordResponse } from "@/lib/engine";
import { TobanError } from "@/lib/errors";
import { assertDemoWrites, readJson, withStore } from "@/server/http";

export async function POST(request: Request) {
  return withStore(async (store) => {
    assertDemoWrites();
    const body = await readJson(request);
    if (typeof body.eventId !== "string" || typeof body.body !== "string") {
      throw new TobanError("アラートと対応の内容が必要です。");
    }
    return recordResponse(store, {
      eventId: body.eventId,
      author: typeof body.author === "string" ? body.author : "",
      body: body.body,
      pin: body.pin === true,
    });
  });
}
