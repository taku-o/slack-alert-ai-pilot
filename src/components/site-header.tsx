import Link from "next/link";
import type { ReactNode } from "react";

const LINKS = [
  { href: "/", id: "desk", label: "スレッド" },
  { href: "/playbooks", id: "playbooks", label: "方針" },
  { href: "/about", id: "about", label: "調査" },
] as const;

export function SiteHeader({
  current,
  children,
}: {
  current: (typeof LINKS)[number]["id"];
  children?: ReactNode;
}) {
  return (
    <header className="border-b border-[oklch(0.38_0.04_50)] bg-[oklch(0.27_0.03_50)] text-[oklch(0.96_0.015_95)]">
      <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-4 px-4 py-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs tracking-[0.18em] text-[oklch(0.8_0.03_85)]">ALERT DESK</p>
            <h1 className="font-mincho text-4xl leading-none">当番</h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-[oklch(0.88_0.02_90)]">
              アラートの投稿にスレッドを作り、対応はその中に残します。知っている種類なら、部屋のタイムラインではなく、そのスレッドに「このように対応してください」と返します。
            </p>
          </div>
          {children}
        </div>
        <nav className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {LINKS.map((link) => (
            <Link
              key={link.id}
              href={link.href}
              aria-current={link.id === current ? "page" : undefined}
              className={
                link.id === current
                  ? "underline decoration-[oklch(0.8_0.03_85)] underline-offset-4"
                  : "text-[oklch(0.8_0.03_85)]"
              }
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
