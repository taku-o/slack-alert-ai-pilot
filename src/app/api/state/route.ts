import { claudeMode, demoWritesAllowed } from "@/lib/claude";
import { loadDesk } from "@/lib/engine";
import { withStore } from "@/server/http";

export async function GET() {
  return withStore((store) => ({
    ...loadDesk(store),
    claudeMode: claudeMode(),
    demoWrites: demoWritesAllowed(),
  }));
}
