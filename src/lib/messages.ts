import type { Knowledge, RenderedKnowledge } from "./types";
import { formatJst } from "./time";

export function renderKnowledge(knowledge: Knowledge): RenderedKnowledge {
  const rooms = knowledge.rooms.join("、");
  if (knowledge.status === "first") {
    return {
      title: "初めて見ました",
      paragraphs: [
        `種類「${knowledge.kindName}」として、方針グループ「${knowledge.groupName}」に記録します。`,
        "案内はこのアラートのスレッドにだけ書きます。対応もこのスレッドに残してください。定石にすると、次の同じ種類では、その投稿のスレッドに「このように対応してください」と返します。",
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
        "このスレッドに対応を書いて定石にすると、次のアラートのスレッドでその手順を案内します。",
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
    "案内は部屋のタイムラインには書かず、アラートの投稿にスレッドを作ってそこに返します。",
    "変えるときは `/toban group グループ名` です。過去のログは `/toban import` で台帳に入れます。そのときも部屋には書きません。",
  ].join("\n");
}
