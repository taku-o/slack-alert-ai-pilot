import { moveChannel } from "@/lib/engine";
import { TobanError } from "@/lib/errors";
import { assertDemoWrites, readJson, withStore } from "@/server/http";

export async function POST(request: Request) {
  return withStore(async (store) => {
    assertDemoWrites();
    const body = await readJson(request);
    if (typeof body.channelId !== "string" || typeof body.groupId !== "string") {
      throw new TobanError("部屋と方針グループが必要です。");
    }
    moveChannel(store, body.channelId, body.groupId);
    return { ok: true };
  });
}
