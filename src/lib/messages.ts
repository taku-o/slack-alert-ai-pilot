import type { Knowledge, RenderedKnowledge } from "./types";
import { formatJst } from "./time";

export function renderKnowledge(knowledge: Knowledge): RenderedKnowledge {
  const rooms = knowledge.rooms.join("、");
  if (knowledge.status === "first") {
    return {
      title: "初めて見ました",
      paragraphs: [
        `種類「${knowledge.kindName}」として、方針グループ「${knowledge.groupName}」に記録します。`,
        "このスレッドに、今回やったことを書いてください。次の同じ種類では「前回はこう対応しました」と出します。",
        "毎回の手順にするなら「一次対応: 手順」と書いてください。その手順は次のアラートのスレッドで案内します。",
        `一次対応は ${rooms} で共有します。`,
      ],
    };
  }
  if (knowledge.status === "unpinned") {
    return {
      title: "前回の対応があります",
      paragraphs: [
        `「${knowledge.kindName}」は ${knowledge.count} 回目です。一次対応はまだ決まっていません。方針グループは「${knowledge.groupName}」。`,
        previousLine(knowledge.previous),
        "一次対応にするなら、このスレッドに「一次対応: 手順」と書いてください。",
      ],
    };
  }
  const lines = [
    "一次対応はこのようにしてください。",
    knowledge.guidance,
    `${knowledge.author}が ${formatJst(knowledge.pinnedAt)} に一次対応にしました。方針グループ「${knowledge.groupName}」（${rooms}）で使います。`,
  ];
  if (knowledge.previous) lines.push(previousLine(knowledge.previous));
  return {
    title: "一次対応があります",
    paragraphs: lines,
  };
}

function previousLine(previous: { author: string; body: string; at: string } | null): string {
  if (!previous) return "前回の対応記録はまだありません。";
  return `前回はこう対応しました。${previous.author}（${formatJst(previous.at)}）: ${previous.body}`;
}

export function welcomeText(groupName: string, rooms: string[]): string {
  return [
    `当番をこの部屋に入れました。方針グループは「${groupName}」です。`,
    `同じグループの部屋（${rooms.join("、")}）では、一次対応を共有します。`,
    "案内は部屋のタイムラインには書かず、アラートの投稿にスレッドを作ってそこに返します。",
    "スレッドに対応を書くと記録します。「一次対応: 手順」はそのまま次回の手順になります。それ以外は「前回はこう対応しました」として出します。",
    "変えるときは `/toban group グループ名` です。過去のログは `/toban import` で台帳に入れます。そのときも部屋には書きません。",
  ].join("\n");
}
