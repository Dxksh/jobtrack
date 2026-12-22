import { placedLines, type Placed } from "./cv.ts";
import type { CvDoc, Fact } from "./types.ts";

const WORDS = ["two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const SCALE: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6 };

/** Every number in the text as a plain value, so "10M+" and "10 million" are equal. */
export function numbersIn(text: string): Map<string, string> {
  const found = new Map<string, string>();
  const digits = /(?<![A-Za-z\d.-])(\d[\d,]*(?:\.\d+)?)(?:\s?(million|thousand|k|m)(?![a-z]))?(\s?%)?/gi;
  for (const m of text.matchAll(digits)) {
    const value = Number(m[1].replaceAll(",", "")) * (SCALE[m[2]?.toLowerCase()] ?? 1);
    found.set(`${value}${m[3] ? "%" : ""}`, m[0].trim().replace(/,$/, ""));
  }
  for (const m of text.toLowerCase().matchAll(/[a-z]+/g)) {
    const i = WORDS.indexOf(m[0]);
    if (i >= 0) found.set(String(i + 2), m[0]);
  }
  return found;
}

const nameKey = (s: string) => s.toLowerCase().replace(/['’]s$/, "").replace(/[^a-z0-9+#]/g, "");

/** Names of tools, companies and so on: words with a capital that don't start a sentence. */
export function namesIn(text: string): string[] {
  const names: string[] = [];
  let sentenceStart = true;
  for (const raw of text.split(/[\s/]+/)) {
    const word = raw.replace(/^[^A-Za-z0-9.]+|[^A-Za-z0-9+#]+$/g, "");
    const inner = /[A-Z]/.test(word.slice(1));
    if (word && /[A-Z]/.test(word) && (!sentenceStart || inner)) names.push(word);
    sentenceStart = /[.!?;:]$/.test(raw) || (sentenceStart && !word);
  }
  return names;
}

const quoted = (items: string[]) => items.map((i) => `“${i}”`).join(", ");

/** Reasons a line can't be traced back to confirmed facts. Empty means it can. */
export function problemsWith(
  { line, entry, kind }: Placed,
  facts: Map<string, Fact>,
  allowed = "",
): string[] {
  const cited = line.facts.map((id) => facts.get(id));
  const known = cited.filter((f) => f !== undefined);
  const problems: string[] = [];
  if (known.length === 0) problems.push("No fact in your profile backs this up.");
  else if (known.length < cited.length) problems.push("A fact behind this line is no longer in your profile.");
  if (known.some((f) => !f.confirmed)) problems.push("You haven’t confirmed every fact behind this.");
  if (known.length === 0) return problems;

  const claim = kind === "entries" && line.label ? `${line.label} . ${line.text}` : line.text;
  const source = known.map((f) => f.text).join(" . ") + (entry ? ` . ${entry.title} . ${entry.org} . ${entry.dates}` : "");
  const sourceNumbers = numbersIn(source);
  const newNumbers = [...numbersIn(claim)].filter(([value]) => !sourceNumbers.has(value)).map(([, shown]) => shown);
  if (newNumbers.length) problems.push(`${quoted(newNumbers)} isn’t in the facts behind this line.`);

  const words = new Set(`${source} ${allowed}`.split(/[\s/()-]+/).map(nameKey));
  const has = (name: string) => words.has(nameKey(name)) || name.split("-").every((p) => words.has(nameKey(p)));
  const newNames = [...new Set(namesIn(claim).filter((n) => !has(n)))];
  if (newNames.length) problems.push(`${quoted(newNames)} isn’t in the facts behind this line.`);
  return problems;
}

/** Line id to problems, for lines that still need his eye. */
export function flags(doc: CvDoc, facts: Fact[], allowed = ""): Record<string, string[]> {
  const byId = new Map(facts.map((f) => [f.id, f]));
  const out: Record<string, string[]> = {};
  for (const placed of placedLines(doc)) {
    if (placed.line.accepted) continue;
    const problems = problemsWith(placed, byId, allowed);
    if (problems.length) out[placed.line.id] = problems;
  }
  return out;
}
