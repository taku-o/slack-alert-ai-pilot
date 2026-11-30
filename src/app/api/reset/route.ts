import { claudeMode, demoWritesAllowed } from "@/lib/claude";
import { loadDesk } from "@/lib/engine";
import { resetDemo } from "@/lib/seed";
import { assertDemoWrites, withStore } from "@/server/http";

export async function POST() {
  return withStore((store) => {
    assertDemoWrites();
    resetDemo(store);
    return {
      ...loadDesk(store),
      claudeMode: claudeMode(),
      demoWrites: demoWritesAllowed(),
    };
  });
}
