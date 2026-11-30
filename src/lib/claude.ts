import { spawn } from "node:child_process";
import type { Location } from "./types";

export type Investigation = {
  mode: "mock" | "cli";
  summary: string;
  locations: Location[];
  proposedFix: string;
  confidence: "low" | "medium" | "high";
  raw: string;
};

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    summary: { type: "string" },
    locations: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          path: { type: "string" },
          line: { type: ["integer", "null"] },
          why: { type: "string" },
        },
        required: ["path", "line", "why"],
      },
    },
    proposed_fix: { type: "string" },
    confidence: { type: "string", enum: ["low", "medium", "high"] },
  },
  required: ["summary", "locations", "proposed_fix", "confidence"],
};

export function claudeMode(): "mock" | "cli" {
  return process.env.TOBAN_CLAUDE === "cli" ? "cli" : "mock";
}

export function demoWritesAllowed(): boolean {
  return process.env.TOBAN_DEMO !== "0";
}

export async function investigateAlert(input: {
  title: string;
  body: string;
  kindName: string;
  guidance: string | null;
}): Promise<Investigation> {
  if (claudeMode() === "mock") {
    return mockInvestigation(input.kindName);
  }
  const prompt = [
    "あなたは当番ボットから呼ばれた Claude Code です。アラートの原因になりそうな箇所を、このリポジトリの中から読んで示してください。",
    "ファイルの変更、コミット、push、pull request の作成はしないでください。Read、Grep、Glob だけで調べてください。",
    "開いていないファイルのパスを作らないでください。見つからなければ locations は空配列にし、summary にその旨を書いてください。",
    "",
    `種類: ${input.kindName}`,
    `アラート: ${input.title}`,
    input.body ? `本文: ${input.body}` : "",
    input.guidance ? `人が登録した定石: ${input.guidance}` : "定石: まだない",
    "",
    "summary は日本語で、何が起きていそうかを一文で。proposed_fix は人が確認するための提案で、実行済みのように書かないでください。",
  ]
    .filter(Boolean)
    .join("\n");

  try {
    const stdout = await runClaude(prompt);
    return parseClaude(stdout);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Claude Code の起動に失敗しました。";
    return {
      mode: "cli",
      summary: message,
      locations: [],
      proposedFix: "ファイルは変更していません。",
      confidence: "low",
      raw: message,
    };
  }
}

export function prHandoff(input: {
  kindName: string;
  title: string;
  body: string;
  guidance: string | null;
  investigation: Investigation | null;
}): string {
  const locations =
    input.investigation && input.investigation.locations.length > 0
      ? input.investigation.locations
          .map((location) => `- ${location.path}${location.line ? `:${location.line}` : ""} … ${location.why}`)
          .join("\n")
      : "- まだ箇所は特定していません。";
  return [
    "# 当番から Claude Code への依頼",
    "",
    "アラート対応の下書きです。当番はコードを変更しません。",
    "",
    `種類: ${input.kindName}`,
    `アラート: ${input.title}`,
    input.body ? `本文: ${input.body}` : "",
    input.guidance ? `定石: ${input.guidance}` : "定石: まだない",
    "",
    "調べた箇所:",
    locations,
    "",
    input.investigation ? `見立て: ${input.investigation.summary}` : "",
    input.investigation ? `提案: ${input.investigation.proposedFix}` : "",
    "",
    "お願い:",
    "上の箇所を読み、原因だと言えるなら下書きの pull request を作ってください。",
    "push はしないでください。確信が持てない変更は入れず、疑わしい点を PR の説明に残してください。",
  ]
    .filter((line) => line !== "")
    .join("\n");
}

function mockInvestigation(kindName: string): Investigation {
  const known = MOCKS[kindName] ?? {
    summary: `「${kindName}」に対応する見本の箇所は登録していません。`,
    locations: [] as Location[],
    proposedFix: "会社のリポジトリで TOBAN_CLAUDE=cli にすると、Claude Code が読みにいきます。当番はファイルを変えません。",
  };
  return {
    mode: "mock",
    summary: `デモの見立てです。${known.summary}`,
    locations: known.locations,
    proposedFix: known.proposedFix,
    confidence: "low",
    raw: "mock",
  };
}

const MOCKS: Record<string, { summary: string; locations: Location[]; proposedFix: string }> = {
  PodCrashLooping: {
    summary: "api のメモリ上限が、直前のデプロイで下がった可能性として見ています。",
    locations: [
      {
        path: "deploy/api/deployment.yaml",
        line: 42,
        why: "memory limit を確認する想定の箇所。デモ用のパスで、このリポジトリにはありません。",
      },
    ],
    proposedFix: "上限を戻す差分を人が見てから出す。当番はファイルを変更しません。",
  },
  DiskAlmostFull: {
    summary: "ノードのディスク使用率が上がった、という見本です。ログのローテート設定を先に見ます。",
    locations: [
      {
        path: "ops/alerts/node-disk.yaml",
        line: 18,
        why: "閾値の定義。デモ用のパスです。",
      },
    ],
    proposedFix: "古いログを消す前に、どのディレクトリが増えているかを人が確認する。",
  },
  決済拒否率上昇: {
    summary: "checkout の認可処理が、直近の変更で拒否を増やした可能性として見ています。",
    locations: [
      {
        path: "services/checkout/src/authorize.ts",
        line: 118,
        why: "拒否を返す分岐。デモ用のパスです。",
      },
    ],
    proposedFix: "先に決済代行の障害を切り分け、自社起因と分かってから差分を見る。",
  },
};

function runClaude(prompt: string): Promise<string> {
  const repo = process.env.TOBAN_REPO || process.cwd();
  return new Promise((resolve, reject) => {
    const child = spawn(
      "claude",
      [
        "--bare",
        "-p",
        prompt,
        "--allowedTools",
        "Read,Grep,Glob",
        "--permission-prompts",
        "none",
        "--output-format",
        "json",
        "--json-schema",
        JSON.stringify(SCHEMA),
      ],
      { cwd: repo, env: process.env, stdio: ["ignore", "pipe", "pipe"] },
    );
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error("Claude Code が 2 分以内に終わりませんでした。"));
    }, 120_000);
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (error: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      if (error.code === "ENOENT") {
        reject(new Error("claude コマンドが見つかりません。Claude Code を入れて TOBAN_CLAUDE=cli にしてください。"));
        return;
      }
      reject(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0 && !stdout.trim()) {
        reject(new Error(stderr.trim() || `Claude Code が終了コード ${code} で止まりました。`));
        return;
      }
      resolve(stdout);
    });
  });
}

function parseClaude(stdout: string): Investigation {
  let parsed: { result?: string; structured_output?: Record<string, unknown> };
  try {
    parsed = JSON.parse(stdout) as { result?: string; structured_output?: Record<string, unknown> };
  } catch {
    return {
      mode: "cli",
      summary: "Claude Code の応答を JSON として読めませんでした。",
      locations: [],
      proposedFix: "ファイルは変更していません。",
      confidence: "low",
      raw: stdout.slice(0, 4000),
    };
  }
  const structured = parsed.structured_output;
  if (!structured || typeof structured.summary !== "string") {
    return {
      mode: "cli",
      summary: parsed.result || "Claude Code は構造化された箇所を返しませんでした。",
      locations: [],
      proposedFix: "ファイルは変更していません。場所は、構造化して返したときだけ表示します。",
      confidence: "low",
      raw: stdout.slice(0, 4000),
    };
  }
  const locations = Array.isArray(structured.locations)
    ? structured.locations.flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const row = item as { path?: unknown; line?: unknown; why?: unknown };
        if (typeof row.path !== "string" || typeof row.why !== "string") return [];
        return [
          {
            path: row.path,
            line: typeof row.line === "number" ? row.line : null,
            why: row.why,
          },
        ];
      })
    : [];
  const confidence = structured.confidence === "high" || structured.confidence === "medium" ? structured.confidence : "low";
  return {
    mode: "cli",
    summary: structured.summary,
    locations,
    proposedFix: typeof structured.proposed_fix === "string" ? structured.proposed_fix : "",
    confidence,
    raw: stdout.slice(0, 4000),
  };
}
