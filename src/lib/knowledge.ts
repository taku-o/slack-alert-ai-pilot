import type { Knowledge, PriorResponse } from "./types";
import type { ResponseRow } from "./store";

export function buildKnowledge(input: {
  kindName: string;
  groupName: string;
  rooms: string[];
  count: number;
  responses: ResponseRow[];
}): Knowledge {
  const pinned = input.responses.find((response) => response.pinned);
  if (!pinned && input.count <= 1) {
    return {
      status: "first",
      kindName: input.kindName,
      groupName: input.groupName,
      rooms: input.rooms,
    };
  }
  if (!pinned) {
    return {
      status: "unpinned",
      kindName: input.kindName,
      groupName: input.groupName,
      count: input.count,
      rooms: input.rooms,
      notes: input.responses.slice(-3).map((response) => ({
        author: response.author,
        body: response.body,
      })),
      previous: latestAction(input.responses),
    };
  }
  return {
    status: "known",
    kindName: input.kindName,
    groupName: input.groupName,
    count: input.count,
    rooms: input.rooms,
    guidance: pinned.body,
    author: pinned.author,
    pinnedAt: pinned.createdAt,
    previous: latestAction(input.responses),
  };
}

function latestAction(responses: ResponseRow[]): PriorResponse | null {
  const latest = responses.filter((response) => !response.pinned).at(-1);
  if (!latest) return null;
  return { author: latest.author, body: latest.body, at: latest.createdAt };
}
