import { registerPlaybook } from "@/lib/engine";
import { TobanError } from "@/lib/errors";
import { assertDemoWrites, readJson, withStore } from "@/server/http";

export async function POST(request: Request) {
  return withStore(async (store) => {
    assertDemoWrites();
    const body = await readJson(request);
    if (typeof body.groupId !== "string" || typeof body.name !== "string" || typeof body.body !== "string") {
      throw new TobanError("方針グループ、種類、対応方針が必要です。");
    }
    return registerPlaybook(store, {
      groupId: body.groupId,
      name: body.name,
      author: typeof body.author === "string" ? body.author : "",
      body: body.body,
    });
  });
}
