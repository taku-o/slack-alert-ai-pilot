export type AlertStatus = "firing" | "resolved";

export type Location = {
  path: string;
  line: number | null;
  why: string;
};

export type Knowledge =
  | {
      status: "first";
      kindName: string;
      groupName: string;
      rooms: string[];
    }
  | {
      status: "unpinned";
      kindName: string;
      groupName: string;
      count: number;
      rooms: string[];
      notes: { author: string; body: string }[];
      previous: PriorResponse | null;
    }
  | {
      status: "known";
      kindName: string;
      groupName: string;
      count: number;
      rooms: string[];
      guidance: string;
      author: string;
      pinnedAt: string;
      previous: PriorResponse | null;
    };

export type PriorResponse = {
  author: string;
  body: string;
  at: string;
};

export type DeskEvent = {
  id: string;
  channelId: string;
  kindId: string;
  kindName: string;
  groupId: string;
  groupName: string;
  title: string;
  body: string;
  status: AlertStatus;
  source: string;
  createdAt: string;
  repeatedRecently: boolean;
  knowledge: Knowledge;
  responses: {
    id: string;
    author: string;
    body: string;
    pinned: boolean;
    createdAt: string;
  }[];
  investigations: {
    id: string;
    mode: string;
    summary: string;
    locations: Location[];
    proposedFix: string;
    confidence: string;
    createdAt: string;
  }[];
};

export type DeskState = {
  claudeMode: "mock" | "cli";
  demoWrites: boolean;
  groups: {
    id: string;
    name: string;
    description: string;
    channels: { id: string; name: string; slackChannelId: string | null }[];
    kinds: {
      id: string;
      name: string;
      count: number;
      guidance: string | null;
      author: string | null;
      pinnedAt: string | null;
      lastAt: string | null;
      notes: {
        id: string;
        author: string;
        body: string;
        pinned: boolean;
        createdAt: string;
      }[];
    }[];
  }[];
  events: DeskEvent[];
};

export type RenderedKnowledge = {
  title: string;
  paragraphs: string[];
};
