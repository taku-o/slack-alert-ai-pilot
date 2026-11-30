import { pinResponse } from "@/lib/engine";
import { TobanError } from "@/lib/errors";
import { assertDemoWrites, readJson, withStore } from "@/server/http";

export async function POST(request: Request) {
  return withStore(async (store) => {
    assertDemoWrites();
    const body = await readJson(request);
    if (typeof body.responseId !== "string") {
      throw new TobanError("どの対応を定石にするか指定してください。");
    }
    pinResponse(store, body.responseId);
    return { ok: true };
  });
}
