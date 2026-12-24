import type { Reply } from "./types.ts";

export const lengthOf = (text: string, unit: Reply["unit"]) =>
  unit === "characters" ? text.trim().length : text.trim().split(/\s+/).filter(Boolean).length;

/** How far an answer runs over its limit, or 0. */
export const overBy = (r: Pick<Reply, "text" | "limit" | "unit">) => (r.limit ? Math.max(0, lengthOf(r.text, r.unit) - r.limit) : 0);

export function lengthNote(r: Pick<Reply, "text" | "limit" | "unit">): string {
  const over = overBy(r);
  const n = over || lengthOf(r.text, r.unit);
  const unit = n === 1 && (over || !r.limit) ? r.unit.slice(0, -1) : r.unit;
  return over ? `${over} ${unit} over the limit` : r.limit ? `${n} of ${r.limit} ${r.unit}` : `${n} ${unit}`;
}

/** Adds what he said to the questions put to him to the notes he already gave. */
export function addNotes(notes: string, asked: string[], said: string[]): string {
  const added = asked.map((q, i) => (said[i]?.trim() ? `${q}\n${said[i].trim()}` : "")).filter(Boolean);
  return [notes.trim(), ...added].filter(Boolean).join("\n\n");
}
