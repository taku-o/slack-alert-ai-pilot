import type { Knowledge, RenderedKnowledge } from "./types";
import { formatJst } from "./time";

export function renderKnowledge(knowledge: Knowledge): RenderedKnowledge {
  const rooms = knowledge.rooms.join("、");
  if (knowledge.status === "first") {
    return {
      title: "初めて見ました",
      paragraphs: [
        `種類「${knowledge.kindName}」として、方針グループ「${knowledge.groupName}」に記録します。`,
        "スレッドに対応を書き、定石にすると、次に同じ種類が来たとき「このように対応してください」と案内します。",
        `この定石は ${rooms} で共有します。`,
      ],
    };
  }
  if (knowledge.status === "unpinned") {
    const notes =
      knowledge.notes.length === 0
        ? "これまでのメモはありません。"
        : `これまでのメモ: ${knowledge.notes
            .map((note) => `${note.author}「${note.body}」`)
            .join(" / ")}`;
    return {
      title: "同じ種類です。定石はまだありません",
      paragraphs: [
        `「${knowledge.kindName}」は ${knowledge.count} 回目です。方針グループは「${knowledge.groupName}」。`,
        notes,
        "対応を書いて定石にすると、次からその手順を案内します。",
      ],
    };
  }
  return {
    title: "この種類は知っています",
    paragraphs: [
      "このように対応してください。",
      knowledge.guidance,
      `${knowledge.author}が ${formatJst(knowledge.pinnedAt)} に定石にしました。方針グループ「${knowledge.groupName}」（${rooms}）で使います。`,
    ],
  };
}

export function welcomeText(groupName: string, rooms: string[]): string {
  return [
    `当番をこの部屋に入れました。方針グループは「${groupName}」です。`,
    `同じグループの部屋（${rooms.join("、")}）では、定石を共有します。`,
    "変えるときは `/toban group グループ名` です。アラートは `[FIRING]` や `アラート:`、Alertmanager の受信で記録します。",
  ].join("\n");
}
