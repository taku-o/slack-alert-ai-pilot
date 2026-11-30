import { createGroup } from "@/lib/engine";
import { TobanError } from "@/lib/errors";
import { assertDemoWrites, readJson, withStore } from "@/server/http";

export async function POST(request: Request) {
  return withStore(async (store) => {
    assertDemoWrites();
    const body = await readJson(request);
    if (typeof body.name !== "string") {
      throw new TobanError("グループ名が必要です。");
    }
    return createGroup(store, {
      name: body.name,
      description: typeof body.description === "string" ? body.description : undefined,
    });
  });
}
