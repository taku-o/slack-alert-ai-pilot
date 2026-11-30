"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { SiteHeader } from "@/components/site-header";
import { renderKnowledge } from "@/lib/messages";
import { formatJst } from "@/lib/time";
import type { DeskEvent, DeskState, Knowledge } from "@/lib/types";

const PRESETS = [
  {
    id: "crash",
    label: "Pod の再起動ループ",
    title: "[FIRING:1] PodCrashLooping (api)",
    body: "api-1ab2cd-zzzzz が再起動を繰り返しています。",
    labels: { alertname: "PodCrashLooping", service: "api", pod: "api-1ab2cd-zzzzz" },
  },
  {
    id: "disk",
    label: "ディスク残量",
    title: "[FIRING:1] DiskAlmostFull on 10.0.4.18",
    body: "使用率 91%。どのディレクトリが増えているかはまだ見ていません。",
    labels: { alertname: "DiskAlmostFull", instance: "10.0.4.18" },
  },
  {
    id: "pay",
    label: "決済拒否率",
    title: "【発火】決済拒否率上昇",
    body: "直近15分の拒否率が 12% です。",
    labels: { alertname: "決済拒否率上昇", service: "checkout" },
  },
  { id: "custom", label: "自分で書く", title: "", body: "", labels: {} },
];

type PlacedChannel = {
  id: string;
  name: string;
  groupId: string;
  groupName: string;
  description: string;
};

export function Desk({ initial }: { initial: DeskState }) {
  const [state, setState] = useState(initial);
  const [error, setError] = useState("");
  const [channelId, setChannelId] = useState("room-a");
  const [eventId, setEventId] = useState("event-crash");
  const [preset, setPreset] = useState("crash");
  const [customTitle, setCustomTitle] = useState("");
  const [customBody, setCustomBody] = useState("");
  const [author, setAuthor] = useState("あなた");
  const [note, setNote] = useState("");
  const [pin, setPin] = useState(true);
  const [busy, setBusy] = useState("");
  const [draft, setDraft] = useState("");
  const [groupName, setGroupName] = useState("");

  async function reload(): Promise<DeskState | null> {
    const next = await request<DeskState>("/api/state");
    setState(next);
    return next;
  }

  const channels = useMemo<PlacedChannel[]>(() => {
    if (!state) return [];
    return state.groups.flatMap((group) =>
      group.channels.map((channel) => ({
        id: channel.id,
        name: channel.name,
        groupId: group.id,
        groupName: group.name,
        description: group.description,
      })),
    );
  }, [state]);

  const channel = channels.find((item) => item.id === channelId) ?? channels[0];
  const events = state?.events.filter((event) => event.channelId === channel?.id) ?? [];
  const selected = events.find((event) => event.id === eventId);
  const group = state?.groups.find((item) => item.id === channel?.groupId);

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

  if (!channel || !group) {
    return (
      <main className="mx-auto flex min-h-full max-w-3xl flex-col justify-center px-6 py-16">
        <p className="font-mincho text-3xl">当番</p>
        <p className="mt-3 text-muted-foreground">部屋がまだありません。</p>
      </main>
    );
  }

  return (
    <div className="min-h-full">
      <SiteHeader current="desk">
        <Button
          variant="outline"
          className="border-[oklch(0.7_0.03_80)] bg-transparent text-[oklch(0.96_0.015_95)]"
          disabled={Boolean(busy)}
          onClick={() =>
            run("戻しています", async () => {
              if (!window.confirm("見本の記録に戻します。いま足したメモは消えます。")) return;
              const next = await request<DeskState>("/api/reset", { method: "POST" });
              setState(next);
              setChannelId("room-a");
              setEventId("event-crash");
              setDraft("");
            })
          }
        >
          見本に戻す
        </Button>
      </SiteHeader>

      <main className="mx-auto grid w-full min-w-0 max-w-6xl gap-4 px-4 py-4 *:min-w-0 lg:grid-cols-[17rem_minmax(0,1fr)_22rem]">
        <aside className="min-w-0 space-y-4">
          <section className="min-w-0">
            <h2 className="text-xs tracking-widest text-muted-foreground">部屋</h2>
            <div className="mt-2 flex w-full min-w-0 gap-2 overflow-x-auto lg:flex-col">
              {channels.map((item) => (
                <Button
                  key={item.id}
                  variant={item.id === channel.id ? "default" : "outline"}
                  className="shrink-0 justify-start lg:w-full"
                  onClick={() => {
                    setChannelId(item.id);
                    const first = state.events.find((event) => event.channelId === item.id);
                    setEventId(first?.id ?? "");
                    setDraft("");
                  }}
                >
                  <span>{item.name}</span>
                  <span className="ml-auto text-[10px] opacity-70">{item.groupName}</span>
                </Button>
              ))}
            </div>
          </section>

          <Card size="sm">
            <CardHeader>
              <CardTitle>方針グループ</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm leading-6">{group.description}</p>
              <Label htmlFor="group">この部屋のグループ</Label>
              <select
                id="group"
                className="h-8 w-full rounded-lg border border-input bg-card px-2 text-sm"
                value={group.id}
                onChange={(event) =>
                  run("移しています", async () => {
                    await request("/api/channels", {
                      method: "POST",
                      body: JSON.stringify({ channelId: channel.id, groupId: event.target.value }),
                    });
                    await reload();
                  })
                }
              >
                {state.groups.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
              <form
                className="flex gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  run("作っています", async () => {
                    const created = await request<{ id: string }>("/api/groups", {
                      method: "POST",
                      body: JSON.stringify({ name: groupName }),
                    });
                    await request("/api/channels", {
                      method: "POST",
                      body: JSON.stringify({ channelId: channel.id, groupId: created.id }),
                    });
                    setGroupName("");
                    await reload();
                  });
                }}
              >
                <Input
                  aria-label="新しいグループ名"
                  placeholder="新しいグループ"
                  value={groupName}
                  onChange={(event) => setGroupName(event.target.value)}
                />
                <Button type="submit" variant="secondary" disabled={Boolean(busy) || !groupName.trim()}>
                  作る
                </Button>
              </form>
            </CardContent>
          </Card>

          <section>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs tracking-widest text-muted-foreground">このグループの種類</h2>
              <Link href="/playbooks" className="text-xs underline underline-offset-2">
                方針を登録
              </Link>
            </div>
            <ul className="mt-2 space-y-2">
              {group.kinds.length === 0 ? (
                <li className="text-sm text-muted-foreground">まだありません。アラートが来るとここに残ります。</li>
              ) : (
                group.kinds.map((kind) => (
                  <li key={kind.id} className="rounded-lg bg-card px-3 py-2 ring-1 ring-foreground/10">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{kind.name}</span>
                      <span className="text-xs text-muted-foreground">{kind.count}回</span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs leading-5 text-muted-foreground">
                      {kind.guidance ? `一次対応 ${kind.author}: ${kind.guidance}` : "一次対応はまだありません"}
                    </p>
                  </li>
                ))
              )}
            </ul>
          </section>
        </aside>

        <section className="space-y-3">
          {error ? (
            <p className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          <Card>
            <CardHeader>
              <CardTitle>{channel.name} にアラートを流す</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <Label htmlFor="preset">見本</Label>
              <select
                id="preset"
                className="h-8 w-full rounded-lg border border-input bg-card px-2 text-sm"
                value={preset}
                onChange={(event) => setPreset(event.target.value)}
              >
                {PRESETS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
              {preset === "custom" ? (
                <div className="space-y-2">
                  <Input
                    aria-label="アラート名"
                    placeholder="アラート: 何かが止まった"
                    value={customTitle}
                    onChange={(event) => setCustomTitle(event.target.value)}
                  />
                  <Textarea
                    aria-label="アラート本文"
                    placeholder="ログの抜粋"
                    value={customBody}
                    onChange={(event) => setCustomBody(event.target.value)}
                  />
                </div>
              ) : null}
              <p className="text-xs leading-5 text-muted-foreground">
                当番の案内は、この部屋のタイムラインには出ません。アラートの投稿の下にスレッドを作り、そこに返します。種類はアラート名で分け、定石は方針グループの中だけで共有します。
              </p>
              <Button
                disabled={Boolean(busy)}
                onClick={() =>
                  run("流しています", async () => {
                    const chosen = PRESETS.find((item) => item.id === preset) ?? PRESETS[0];
                    const title = preset === "custom" ? customTitle : chosen.title;
                    const body = preset === "custom" ? customBody : chosen.body;
                    const result = await request<{ eventId: string }>("/api/alerts", {
                      method: "POST",
                      body: JSON.stringify({
                        channelId: channel.id,
                        title,
                        body,
                        labels: preset === "custom" ? {} : chosen.labels,
                      }),
                    });
                    setEventId(result.eventId);
                    await reload();
                  })
                }
              >
                {busy === "流しています" ? "流しています" : "この部屋に流す"}
              </Button>
            </CardContent>
          </Card>

          {events.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border px-4 py-10 text-center">
              <p className="font-mincho text-xl">この部屋にはまだアラートがありません</p>
              <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">
                上から流すと記録されます。同じグループで一次対応が決まっていれば、初回からその手順を案内します。前回の対応があれば、それもスレッドに出します。
              </p>
            </div>
          ) : (
            <ul className="space-y-2">
              {events.map((event) => (
                <li key={event.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setEventId(event.id);
                      setDraft("");
                    }}
                    className={`w-full rounded-xl px-3 py-3 text-left ring-1 ring-foreground/10 ${
                      selected?.id === event.id ? "bg-card" : "bg-card/60 hover:bg-card"
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <time className="text-xs text-muted-foreground">{formatJst(event.createdAt)}</time>
                      <StatusBadge knowledge={event.knowledge} status={event.status} />
                    </div>
                    <p className="mt-1 font-medium">{event.kindName}</p>
                    <p className="line-clamp-1 text-sm text-muted-foreground">{event.title}</p>
                    <p className="mt-2 border-l-2 border-[oklch(0.55_0.06_55)] pl-2 text-xs leading-5 text-muted-foreground">
                      スレッド · 当番: {renderKnowledge(event.knowledge).title}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside>
          {selected ? (
            <EventDetail
              event={selected}
              author={author}
              note={note}
              pin={pin}
              busy={busy}
              draft={draft}
              claudeMode={state.claudeMode}
              onAuthor={setAuthor}
              onNote={setNote}
              onPin={setPin}
              onDraft={setDraft}
              onRun={run}
              onReload={reload}
            />
          ) : (
            <div className="rounded-xl border border-dashed border-border px-4 py-8 text-sm leading-6 text-muted-foreground">
              アラートを選ぶと、その投稿のスレッドが開きます。当番の案内と、人の対応はここに並びます。
            </div>
          )}
        </aside>
      </main>
    </div>
  );
}

function EventDetail({
  event,
  author,
  note,
  pin,
  busy,
  draft,
  claudeMode,
  onAuthor,
  onNote,
  onPin,
  onDraft,
  onRun,
  onReload,
}: {
  event: DeskEvent;
  author: string;
  note: string;
  pin: boolean;
  busy: string;
  draft: string;
  claudeMode: "mock" | "cli";
  onAuthor: (value: string) => void;
  onNote: (value: string) => void;
  onPin: (value: boolean) => void;
  onDraft: (value: string) => void;
  onRun: (label: string, work: () => Promise<void>) => Promise<void>;
  onReload: () => Promise<DeskState | null>;
}) {
  const speech = renderKnowledge(event.knowledge);
  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs text-muted-foreground">{formatJst(event.createdAt)} · {event.source}</p>
            <p className="text-[10px] tracking-widest text-muted-foreground">スレッド</p>
            <CardTitle className="font-mincho text-2xl">{event.kindName}</CardTitle>
          </div>
          {event.knowledge.status === "known" ? <span className="seal">一次</span> : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="rounded-lg bg-muted px-3 py-3">
          <p className="text-[10px] tracking-widest text-muted-foreground">アラートの投稿</p>
          <p className="mt-1 text-sm font-medium leading-6">{event.title}</p>
          {event.body && event.body !== event.title ? <p className="mt-1 text-sm leading-6">{event.body}</p> : null}
        </div>
        {event.repeatedRecently ? (
          <p className="text-xs text-destructive">この部屋では直近10分にも同じ種類が出ています。</p>
        ) : null}
        <div className="ml-3 space-y-3 border-l-2 border-[oklch(0.55_0.06_55)] pl-3">
          <p className="text-[10px] tracking-widest text-muted-foreground">当番の返信 · 部屋には書きません</p>
          <div className="rounded-lg bg-[oklch(0.94_0.025_90)] px-3 py-3">
            <p className="text-xs font-medium">当番</p>
            <p className="font-mincho text-lg">{speech.title}</p>
            {speech.paragraphs.map((paragraph) => (
              <p key={paragraph} className="mt-2 text-sm leading-6">
                {paragraph}
              </p>
            ))}
          </div>

          <h3 className="text-xs tracking-widest text-muted-foreground">スレッドに残った対応</h3>
          {event.responses.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">まだ誰も書いていません。</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {event.responses.map((response) => (
                <li key={response.id} className="text-sm leading-6">
                  <span className="font-medium">{response.author}</span>
                  <span className="text-muted-foreground"> · {formatJst(response.createdAt)}</span>
                  {response.pinned ? <Badge className="ml-2">一次対応</Badge> : null}
                  <p>{response.body}</p>
                  {response.pinned ? null : (
                    <Button
                      size="xs"
                      variant="ghost"
                      disabled={Boolean(busy)}
                      onClick={() =>
                        onRun("一次対応にしています", async () => {
                          await request("/api/pin", {
                            method: "POST",
                            body: JSON.stringify({ responseId: response.id }),
                          });
                          await onReload();
                        })
                      }
                    >
                      これを一次対応にする
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}

        <form
          className="space-y-2"
          onSubmit={(formEvent) => {
            formEvent.preventDefault();
            onRun("記録しています", async () => {
              await request("/api/responses", {
                method: "POST",
                body: JSON.stringify({ eventId: event.id, author, body: note, pin }),
              });
              onNote("");
              await onReload();
            });
          }}
        >
          <Label htmlFor="author">書いた人</Label>
          <Input id="author" value={author} onChange={(input) => onAuthor(input.target.value)} />
          <Label htmlFor="note">このスレッドに書く対応</Label>
          <Textarea
            id="note"
            value={note}
            placeholder="何をしたか。手順にするなら「一次対応: 」から書く"
            onChange={(input) => onNote(input.target.value)}
          />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={pin} onChange={(input) => onPin(input.target.checked)} />
            この対応を一次対応にする
          </label>
          <Button type="submit" disabled={Boolean(busy) || !note.trim()}>
            スレッドに記録する
          </Button>
        </form>
        </div>

        <Separator />

        <div className="space-y-2">
          <h3 className="text-xs tracking-widest text-muted-foreground">原因の箇所</h3>
          <p className="text-xs leading-5 text-muted-foreground">
            {claudeMode === "cli"
              ? "Claude Code に読ませます。ファイルの変更や push はしません。"
              : "今はデモの見立てです。会社のマシンで TOBAN_CLAUDE=cli にすると、Claude Code がリポジトリを読みます。"}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              disabled={Boolean(busy)}
              onClick={() =>
                onRun("調べています", async () => {
                  await request("/api/investigate", {
                    method: "POST",
                    body: JSON.stringify({ eventId: event.id }),
                  });
                  await onReload();
                })
              }
            >
              {busy === "調べています" ? "調べています" : "原因の箇所を調べる"}
            </Button>
            <Button
              variant="outline"
              disabled={Boolean(busy)}
              onClick={() =>
                onRun("下書きを作っています", async () => {
                  const result = await request<{ markdown: string }>("/api/draft", {
                    method: "POST",
                    body: JSON.stringify({ eventId: event.id }),
                  });
                  onDraft(result.markdown);
                })
              }
            >
              PR 用の依頼文
            </Button>
          </div>
          {event.investigations.length === 0 ? (
            <p className="text-sm text-muted-foreground">まだ調べていません。</p>
          ) : (
            event.investigations.map((item) => (
              <div key={item.id} className="rounded-lg bg-muted px-3 py-2 text-sm leading-6">
                <p className="text-xs text-muted-foreground">
                  {item.mode === "cli" ? "Claude Code" : "デモ"} · 確度 {item.confidence} · {formatJst(item.createdAt)}
                </p>
                <p className="mt-1">{item.summary}</p>
                {item.locations.length === 0 ? (
                  <p className="text-muted-foreground">箇所は挙がっていません。</p>
                ) : (
                  <ul className="mt-1 font-mono text-xs">
                    {item.locations.map((location) => (
                      <li key={`${location.path}:${location.line}`}>
                        {location.path}
                        {location.line ? `:${location.line}` : ""} — {location.why}
                      </li>
                    ))}
                  </ul>
                )}
                <p className="mt-1">{item.proposedFix}</p>
              </div>
            ))
          )}
          {draft ? (
            <div className="space-y-2">
              <pre className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-[oklch(0.27_0.03_50)] p-3 text-xs leading-5 text-[oklch(0.94_0.015_95)]">
                {draft}
              </pre>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => navigator.clipboard.writeText(draft).catch(() => setBusyClipboard())}
              >
                依頼文をコピー
              </Button>
            </div>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

function StatusBadge({ knowledge, status }: { knowledge: Knowledge; status: string }) {
  if (status === "resolved") return <Badge variant="outline">復旧</Badge>;
  if (knowledge.status === "known") return <Badge>一次対応</Badge>;
  if (knowledge.status === "unpinned") return <Badge variant="secondary">前回あり</Badge>;
  return <Badge variant="outline">初見</Badge>;
}

function setBusyClipboard() {
  window.alert("コピーできませんでした。依頼文を選択してコピーしてください。");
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
