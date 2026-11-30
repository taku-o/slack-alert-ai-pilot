import { Suspense } from "react";
import { connection } from "next/server";
import { Desk } from "@/components/desk";
import { claudeMode, demoWritesAllowed } from "@/lib/claude";
import { loadDesk } from "@/lib/engine";
import { seedDemo } from "@/lib/seed";
import { getStore } from "@/lib/store";

export default function Home() {
  return (
    <Suspense fallback={<p className="px-6 py-16 font-mincho text-3xl">台帳を開いています。</p>}>
      <DeskLoader />
    </Suspense>
  );
}

async function DeskLoader() {
  await connection();
  const store = getStore();
  seedDemo(store);
  const state = {
    ...loadDesk(store),
    claudeMode: claudeMode(),
    demoWrites: demoWritesAllowed(),
  };
  return <Desk initial={state} />;
}
