import { unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { demoWritesAllowed } from "@/lib/claude";
import { TobanError } from "@/lib/errors";
import { seedDemo } from "@/lib/seed";
import { getStore, type Store } from "@/lib/store";

export async function withStore(
  run: (store: Store) => unknown | Promise<unknown>,
): Promise<Response> {
  await connection();
  try {
    const store = getStore();
    seedDemo(store);
    return Response.json(await run(store));
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof TobanError) {
      return Response.json({ error: error.message }, { status: error.status });
    }
    console.error(error);
    return Response.json({ error: "当番の内部で失敗しました。" }, { status: 500 });
  }
}

export function assertDemoWrites(): void {
  if (!demoWritesAllowed()) {
    throw new TobanError("このサーバでは画面からの書き込みを止めています。", 403);
  }
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const body = (await request.json()) as unknown;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new TobanError("JSON オブジェクトが必要です。");
    }
    return body as Record<string, unknown>;
  } catch (error) {
    if (error instanceof TobanError) throw error;
    throw new TobanError("JSON を読めませんでした。");
  }
}
