"use client";

import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SiteHeader } from "@/components/site-header";
import { SAMPLE_ALERT_LOG } from "@/lib/sample-log";
import { formatJst } from "@/lib/time";
import type { DeskState } from "@/lib/types";

type Filter = "all" | "known" | "open";

export function Playbooks({ initial }: { initial: DeskState }) {
  const [state, setState] = useState(initial);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [groupId, setGroupId] = useState(initial.groups[0]?.id ?? "");
  const [kindName, setKindName] = useState("");
  const [author, setAuthor] = useState("あなた");
  const [policy, setPolicy] = useState("");
  const [log, setLog] = useState("");
  const [channelId, setChannelId] = useState(initial.groups[0]?.channels[0]?.id ?? "");

  const locked = !state.demoWrites;
  const channels = state.groups.flatMap((group) =>
    group.channels.map((channel) => ({ ...channel, groupName: group.name })),
  );
  const kindNames = useMemo(
    () => state.groups.flatMap((group) => group.kinds.map((kind) => kind.name)),
    [state.groups],
  );

  async function reload() {
    const next = await request<DeskState>("/api/state");
    setState(next);
  }

  async function run(label: string, work: () => Promise<void>) {
    setBusy(label);
    setError("");
    try {
      await work();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "失敗しました。");
    } finally {
      setBusy("");
    }
  }

  const visible = state.groups
    .map((group) => ({
      ...group,
      kinds: group.kinds.filter((kind) => {
        if (filter === "known" && !kind.guidance) return false;
        if (filter === "open" && kind.guidance) return false;
        const haystack = `${kind.name} ${kind.guidance ?? ""}`.toLocaleLowerCase("ja-JP");
        return haystack.includes(query.trim().toLocaleLowerCase("ja-JP"));
      }),
    }))
    .filter((group) => group.kinds.length > 0 || (filter === "all" && !query.trim()));

  return (
    <div className="min-h-full">
      <SiteHeader current="playbooks" />
      <main className="mx-auto grid w-full min-w-0 max-w-6xl gap-4 px-4 py-4 *:min-w-0 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-4">
          {error ? (
            <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          {locked ? (
            <p className="rounded-lg bg-muted px-3 py-2 text-sm">画面からの登録は止まっています。Slack のスレッドに「一次対応: 手順」と書いてください。</p>
          ) : null}
          <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
            <Input
              aria-label="種類や方針を探す"
              placeholder="種類や方針を探す"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <div className="flex min-w-0 flex-wrap gap-2">
              <FilterButton current={filter} value="all" onClick={setFilter}>すべて</FilterButton>
              <FilterButton current={filter} value="known" onClick={setFilter}>方針あり</FilterButton>
              <FilterButton current={filter} value="open" onClick={setFilter}>方針なし</FilterButton>
            </div>
          </div>

          {visible.every((group) => group.kinds.length === 0) ? (
            <div className="rounded-xl border border-dashed border-border px-4 py-10 text-center">
              <p className="font-mincho text-xl">まだ方針がありません</p>
              <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
                右の欄から種類と対応方針を登録するか、既存のアラートログを読み込んでください。
              </p>
            </div>
          ) : (
            visible.map((group) => (
              <section key={group.id} className="space-y-2">
                <div>
                  <h2 className="font-mincho text-2xl">{group.name}</h2>
                  <p className="text-sm text-muted-foreground">
                    {group.channels.map((channel) => channel.name).join("、") || "部屋なし"}
                    。{group.description}
                  </p>
                </div>
                {group.kinds.length === 0 ? (
                  <p className="text-sm text-muted-foreground">このグループには、条件に合う種類がありません。</p>
                ) : (
                  <ul className="space-y-2">
                    {group.kinds.map((kind) => (
                      <li key={kind.id}>
                        <Card size="sm">
                          <CardHeader>
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <CardTitle>{kind.name}</CardTitle>
                              <div className="flex gap-2">
                                <Badge variant="outline">{kind.count}回</Badge>
                                {kind.guidance ? <Badge>方針あり</Badge> : <Badge variant="secondary">方針なし</Badge>}
                              </div>
                            </div>
                          </CardHeader>
                          <CardContent className="space-y-3">
                            {kind.guidance ? (
                              <blockquote className="border-l-2 border-[oklch(0.55_0.06_55)] pl-3 text-sm leading-6">
                                <p>{kind.guidance}</p>
                                <p className="mt-1 text-xs text-muted-foreground">
                                  {kind.author}
                                  {kind.pinnedAt ? ` · ${formatJst(kind.pinnedAt)}` : ""}
                                </p>
                              </blockquote>
                            ) : (
                              <p className="text-sm text-muted-foreground">一次対応はまだありません。前回の対応だけが、次のスレッドに出ます。</p>
                            )}
                            <p className="text-xs text-muted-foreground">
                              {kind.lastAt ? `最後に見たのは ${formatJst(kind.lastAt)}` : "まだ発生していません"}
                            </p>
                            {kind.notes.filter((note) => !note.pinned).length > 0 ? (
                              <div>
                              <p className="text-xs tracking-widest text-muted-foreground">前回までの対応</p>
                              <ul className="mt-1 space-y-1 text-sm leading-6">
                                {kind.notes
                                  .filter((note) => !note.pinned)
                                  .slice(0, 3)
                                  .map((note) => (
                                    <li key={note.id}>
                                      <span className="font-medium">{note.author}</span>
                                      <span className="text-muted-foreground"> · {formatJst(note.createdAt)}</span>
                                      <p>{note.body}</p>
                                    </li>
                                  ))}
                              </ul>
                              </div>
                            ) : null}
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={locked}
                              onClick={() => {
                                setGroupId(group.id);
                                setKindName(kind.name);
                                setPolicy(kind.guidance ?? "");
                                document.getElementById("policy-form")?.scrollIntoView({ behavior: "smooth" });
                              }}
                            >
                              この種類の方針を書く
                            </Button>
                          </CardContent>
                        </Card>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            ))
          )}
        </div>

        <aside className="space-y-4">
          <Card id="policy-form">
            <CardHeader>
              <CardTitle>方針を登録する</CardTitle>
            </CardHeader>
            <CardContent>
              <form
                className="space-y-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  run("登録しています", async () => {
                    await request("/api/playbooks", {
                      method: "POST",
                      body: JSON.stringify({ groupId, name: kindName, author, body: policy }),
                    });
                    setPolicy("");
                    setNotice(`「${kindName.trim()}」の方針を登録しました。次の同じアラートでは、その投稿のスレッドに案内します。`);
                    await reload();
                  });
                }}
              >
                <p className="text-sm leading-6 text-muted-foreground">
                  まだ出ていない種類でも先に書けます。アラート名そのままでも、種類の名前だけでも同じ種類になります。
                </p>
                <Label htmlFor="policy-group">方針グループ</Label>
                <select
                  id="policy-group"
                  className="h-8 w-full rounded-lg border border-input bg-card px-2 text-sm"
                  value={groupId}
                  onChange={(event) => setGroupId(event.target.value)}
                >
                  {state.groups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                </select>
                <Label htmlFor="policy-kind">種類</Label>
                <Input
                  id="policy-kind"
                  list="known-kinds"
                  placeholder="PodCrashLooping"
                  value={kindName}
                  onChange={(event) => setKindName(event.target.value)}
                />
                <datalist id="known-kinds">
                  {kindNames.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
                <Label htmlFor="policy-author">書いた人</Label>
                <Input id="policy-author" value={author} onChange={(event) => setAuthor(event.target.value)} />
                <Label htmlFor="policy-body">対応方針</Label>
                <Textarea
                  id="policy-body"
                  value={policy}
                  placeholder="直前のデプロイを戻す。OOM ならメモリ上限を見てから出し直す。"
                  onChange={(event) => setPolicy(event.target.value)}
                />
                <Button type="submit" disabled={locked || Boolean(busy) || !kindName.trim() || !policy.trim()}>
                  {busy === "登録しています" ? "登録しています" : "方針を登録する"}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>既存のログを読み込む</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm leading-6 text-muted-foreground">
                JSON、CSV、Alertmanager、Slack の書き出し、テキストをそのまま貼れます。Slack の部屋では `/toban import` が過去の投稿とスレッドを読みます。読み込みは台帳だけで、部屋には書きません。
              </p>
              <Label htmlFor="import-channel">部屋が書いていない行の入れ先</Label>
              <select
                id="import-channel"
                className="h-8 w-full rounded-lg border border-input bg-card px-2 text-sm"
                value={channelId}
                onChange={(event) => setChannelId(event.target.value)}
              >
                {channels.map((channel) => (
                  <option key={channel.id} value={channel.id}>
                    {channel.name}（{channel.groupName}）
                  </option>
                ))}
              </select>
              <Textarea
                aria-label="アラートログ"
                value={log}
                placeholder={"部屋: 部屋C\n\n[FIRING:1] DiskAlmostFull\n対応: 田中: ログをローテートする"}
                onChange={(event) => setLog(event.target.value)}
                className="min-h-36 font-mono text-xs"
              />
              <label className="block text-sm">
                ファイル
                <input
                  className="mt-1 block w-full text-xs"
                  type="file"
                  accept=".json,.jsonl,.csv,.txt,.log"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    file.text().then(setLog).catch(() => setError("ファイルを読めませんでした。"));
                  }}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={locked || Boolean(busy) || !log.trim()}
                  onClick={() =>
                    run("読み込んでいます", async () => {
                      const channel = channels.find((item) => item.id === channelId);
                      const result = await request<{ message: string }>("/api/import", {
                        method: "POST",
                        body: JSON.stringify({ text: log, channel: channel?.name }),
                      });
                      setNotice(result.message);
                      await reload();
                    })
                  }
                >
                  {busy === "読み込んでいます" ? "読み込んでいます" : "読み込む"}
                </Button>
                <Button
                  variant="outline"
                  disabled={locked || Boolean(busy)}
                  onClick={() =>
                    run("見本を入れています", async () => {
                      const result = await request<{ message: string }>("/api/import", {
                        method: "POST",
                        body: JSON.stringify({ text: SAMPLE_ALERT_LOG }),
                      });
                      setNotice(result.message);
                      await reload();
                    })
                  }
                >
                  見本を部屋Cに入れる
                </Button>
              </div>
              {notice ? <p className="whitespace-pre-wrap text-sm leading-6">{notice}</p> : null}
              <details className="text-xs leading-5 text-muted-foreground">
                <summary>読める形</summary>
                <ul className="mt-2 space-y-1">
                  <li>テキストは「部屋:」のあと、「[FIRING]」の行。「定石: 名前: 手順」で方針になります。</li>
                  <li>CSV は channel, title, body, at, author, response, pin。</li>
                  <li>JSON は channel、title、responses。Alertmanager の alerts もそのまま。</li>
                  <li>Slack の書き出しは、アラートの投稿と、そのスレッドの人の返信です。</li>
                  <li>同じ時刻の同じ文、または同じ Slack の時刻は二度入れません。</li>
                </ul>
              </details>
            </CardContent>
          </Card>
        </aside>
      </main>
    </div>
  );
}

function FilterButton({
  current,
  value,
  onClick,
  children,
}: {
  current: Filter;
  value: Filter;
  onClick: (value: Filter) => void;
  children: string;
}) {
  return (
    <Button size="sm" variant={current === value ? "default" : "outline"} onClick={() => onClick(value)}>
      {children}
    </Button>
  );
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  const data = (await response.json()) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || "当番が応答できませんでした。");
  }
  return data;
}
