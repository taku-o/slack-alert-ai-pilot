import { Suspense } from "react";
import { connection } from "next/server";
import { Playbooks } from "@/components/playbooks";
import { claudeMode, demoWritesAllowed } from "@/lib/claude";
import { loadDesk } from "@/lib/engine";
import { seedDemo } from "@/lib/seed";
import { getStore } from "@/lib/store";

export default function PlaybooksPage() {
  return (
    <Suspense fallback={<p className="px-6 py-16 font-mincho text-3xl">方針を開いています。</p>}>
      <PlaybooksLoader />
    </Suspense>
  );
}

async function PlaybooksLoader() {
  await connection();
  const store = getStore();
  seedDemo(store);
  const state = {
    ...loadDesk(store),
    claudeMode: claudeMode(),
    demoWrites: demoWritesAllowed(),
  };
  return <Playbooks initial={state} />;
}
