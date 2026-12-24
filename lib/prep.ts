import type { Prep } from "./types.ts";

export const MOST_AT_ONCE = 15;

/** Questions pasted one to a line, without the numbers or bullets they were listed with. */
export function splitQuestions(text: string): string[] {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/^\s*(?:\(?\d{1,2}[.):]|[-*•–])\s+/, "").trim());
  return [...new Set(lines.filter(Boolean))].slice(0, MOST_AT_ONCE);
}

/** Whether there are notes to speak from yet. */
export const drafted = (p: Prep) => p.open !== "" || p.points.length > 0;

/** Seconds as a clock, such as 1:05. */
export const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
