export type ParsedResponseNote = {
  body: string;
  playbook: boolean;
};

const PLAYBOOK =
  /^(?:一次対応|こう対応する|このように対応する|こう対応|このように対応|定石にする|定石|方針)\s*[:：]?\s*([\s\S]+)$/;

export function parseResponseNote(text: string): ParsedResponseNote {
  const trimmed = text.trim();
  const match = trimmed.match(PLAYBOOK);
  const body = match?.[1]?.trim() ?? "";
  if (!match || !body) return { body: trimmed, playbook: false };
  return { body, playbook: true };
}
