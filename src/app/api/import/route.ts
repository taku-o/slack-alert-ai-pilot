import { describeImport, importAlertLog } from "@/lib/import-log";
import { TobanError } from "@/lib/errors";
import { assertDemoWrites, readJson, withStore } from "@/server/http";

export async function POST(request: Request) {
  return withStore(async (store) => {
    assertDemoWrites();
    const body = await readJson(request);
    if (typeof body.text !== "string") {
      throw new TobanError("ログの本文が必要です。");
    }
    const report = importAlertLog(store, {
      text: body.text,
      channel: typeof body.channel === "string" ? body.channel : undefined,
    });
    return { ...report, message: describeImport(report) };
  });
}
