import type { Line } from "./types.ts";

export type Piece = { text: string; changed: boolean };

/** Punctuation and capitals around a word don't make it a different word, unless they are all that changed. */
const plain = (w: string) => w.toLowerCase().replace(/^\(+|[.,;:)]+$/g, "") || w;

function join(words: [string, boolean][]): Piece[] {
  const pieces: Piece[] = [];
  for (const [word, changed] of words) {
    const last = pieces.at(-1);
    if (last?.changed === changed) last.text += ` ${word}`;
    else pieces.push({ text: word, changed });
  }
  return pieces;
}

/** Compares two wordings word by word: what was cut from the old one, and what is new in the new one. */
export function compareWords(before: string, after: string): { before: Piece[]; after: Piece[] } {
  const a = before.split(/\s+/).filter(Boolean);
  const b = after.split(/\s+/).filter(Boolean);
  const onlyMarks = a.map(plain).join(" ") === b.map(plain).join(" ");
  const same = (i: number, j: number) => (onlyMarks ? a[i] === b[j] : plain(a[i]) === plain(b[j]));

  // shared[i][j]: how many words a[i..] and b[j..] have in common, in order.
  const shared = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      shared[i][j] = same(i, j) ? 1 + shared[i + 1][j + 1] : Math.max(shared[i + 1][j], shared[i][j + 1]);

  const old: [string, boolean][] = [];
  const now: [string, boolean][] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && same(i, j)) {
      old.push([a[i++], false]);
      now.push([b[j++], false]);
    } else if (j >= b.length || (i < a.length && shared[i + 1][j] >= shared[i][j + 1])) old.push([a[i++], true]);
    else now.push([b[j++], true]);
  }
  return { before: join(old), after: join(now) };
}

/** Compares two lists item by item, such as a row of skills in a new order. The fewest items that explain the move are marked. */
export function compareItems(before: string[], after: string[]): { before: Piece[]; after: Piece[] } {
  // stay[j]: the longest run of items ending at after[j] that kept their order.
  const at = after.map((s) => before.indexOf(s));
  const stay = at.map(() => 1);
  const from = at.map(() => -1);
  at.forEach((x, j) => at.slice(0, j).forEach((y, i) => { if (y >= 0 && y < x && stay[i] + 1 > stay[j]) [stay[j], from[j]] = [stay[i] + 1, i]; }));
  const still = new Set<string>();
  const ends = stay.map((n, j) => (at[j] < 0 ? 0 : n));
  for (let j = ends.indexOf(Math.max(0, ...ends)); j >= 0; j = from[j]) if (at[j] >= 0) still.add(after[j]);
  const mark = (items: string[]) => join(items.map((s, i) => [i < items.length - 1 ? `${s},` : s, !still.has(s)]));
  return { before: mark(before), after: mark(after) };
}

/** How a CV line differs from the CV it started from. */
export const lineChange = (l: Line): "new" | "changed" | "same" =>
  l.was === null || l.was === undefined ? "new" : l.was === l.text ? "same" : "changed";

/** One sentence on how much of a CV differs from the CV it started from. */
export function changeSummary(lines: Line[], name: string): { count: string; rest: string } {
  const n = { new: 0, changed: 0, same: 0 };
  for (const l of lines) n[lineChange(l)]++;
  if (!n.new && !n.changed) return { count: "", rest: `Every line is the same as on your ${name} CV.` };
  const changed = n.changed && `${n.changed} ${n.changed === 1 ? "line" : "lines"} changed`;
  const added = n.new && (changed ? `${n.new} new` : `${n.new} new ${n.new === 1 ? "line" : "lines"}`);
  const same = n.same === 0 ? "" : n.same === 1 ? " The other line is the same." : ` The other ${n.same} are the same.`;
  return { count: [changed, added].filter(Boolean).join(" and "), rest: `, compared with your ${name} CV.${same}` };
}
