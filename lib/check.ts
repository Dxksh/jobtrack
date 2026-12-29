import { placedLines, type Placed } from "./cv.ts";
import type { CvDoc, Entry, Fact, Job, Letter, Paragraph, Prep, Reply } from "./types.ts";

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

const MONTH = /^(?:(jan)(?:uary)?|(feb)(?:ruary)?|(mar)(?:ch)?|(apr)(?:il)?|(jun)e?|(jul)y?|(aug)(?:ust)?|(sep)t?(?:ember)?|(oct)(?:ober)?|(nov)(?:ember)?|(dec)(?:ember)?)$/;
/** One spelling for a name, so "Dec" and "December" are the same. */
const nameKey = (s: string) => s.toLowerCase().replace(/['’]s$/, "").replace(/[^a-z0-9+#]/g, "").replace(MONTH, (m) => m.slice(0, 3));

/** Names of tools, companies and so on: words with a capital that don't start a sentence. */
export function namesIn(text: string): string[] {
  const names: string[] = [];
  let sentenceStart = true;
  for (const raw of text.split(/[\s/]+/)) {
    const word = raw.replace(/^[^A-Za-z0-9.]+|[^A-Za-z0-9+#]+$/g, "");
    const inner = /[A-Z]/.test(word.slice(1));
    if (word && /[A-Z]/.test(word) && !/^I(['’]\w+)?$/.test(word) && (!sentenceStart || inner)) names.push(word);
    sentenceStart = /[.!?;:]$/.test(raw) || (sentenceStart && !word);
  }
  return names;
}

/** Numbers and names in the old wording that the new one no longer has. */
export function lostFrom(before: string, after: string): string[] {
  const numbers = numbersIn(after);
  const words = new Set(after.split(/[\s/()-]+/).map(nameKey));
  return [
    ...[...numbersIn(before)].filter(([value]) => !numbers.has(value)).map(([, shown]) => shown),
    ...namesIn(before).filter((n) => !words.has(nameKey(n)) && !n.split("-").every((p) => words.has(nameKey(p)))),
  ];
}

const quoted = (items: string[]) => items.map((i) => `“${i}”`).join(", ");

/** Numbers and names in a claim that its source doesn't have. Names may also come from `allowed`. */
function unsupported(claim: string, source: string, allowed: string, behind: string): string[] {
  const problems: string[] = [];
  const sourceNumbers = numbersIn(source);
  const newNumbers = [...numbersIn(claim)].filter(([value]) => !sourceNumbers.has(value)).map(([, shown]) => shown);
  if (newNumbers.length) problems.push(`${quoted(newNumbers)} isn’t in ${behind}.`);

  const words = new Set(`${source} ${allowed}`.split(/[\s/()-]+/).map(nameKey));
  const has = (name: string) => words.has(nameKey(name)) || name.split("-").every((p) => words.has(nameKey(p)));
  const newNames = [...new Set(namesIn(claim).filter((n) => !has(n)))];
  if (newNames.length) problems.push(`${quoted(newNames)} isn’t in ${behind}.`);
  return problems;
}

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
  // What the line said on their own CV is theirs, so only what has been added since needs a fact.
  const source = [...known.map((f) => f.text), line.was ?? ""].join(" . ") + (entry ? ` . ${entry.title} . ${entry.org} . ${entry.dates}` : "");
  return [...problems, ...unsupported(claim, source, allowed, "the facts behind this line")];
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

const MOTIVE =
  /\b(passion\w*|excit\w+|enthusias\w+|thrill\w*|fascinat\w+|inspir\w+|admir\w+|eager|keen|drawn to|attract\w*|appeals?|interests? me|interested in|i (?:enjoy|love|value|want)|would (?:love|like) to|i['’]d (?:love|like) to)\b/i;

const headings = (known: Fact[], entries: Map<string, Entry>) =>
  known.map((f) => entries.get(f.entryId)).filter((e) => e !== undefined).map((e) => `${e.title} . ${e.org} . ${e.location} . ${e.dates}`);

function paragraphProblems(p: Paragraph, facts: Map<string, Fact>, entries: Map<string, Entry>, letter: Letter, job: Job): string[] {
  const cited = p.facts.map((id) => facts.get(id));
  const known = cited.filter((f) => f !== undefined);
  const answers = [p.from.includes("role") && letter.whyRole, p.from.includes("company") && letter.whyCompany].filter((a) => a !== false && a !== "");
  const problems: string[] = [];
  if (known.length < cited.length) problems.push("A fact behind this paragraph is no longer in your profile.");
  if (known.some((f) => !f.confirmed)) problems.push("You haven’t confirmed every fact behind this.");
  if (!known.length && !answers.length && !p.from.includes("posting")) return [...problems, "Nothing in your profile or your answers backs this up."];
  if (!answers.length && MOTIVE.test(p.text)) problems.push("This gives a reason or feeling that isn’t from your own answers.");

  const source = [...known.map((f) => f.text), ...headings(known, entries), ...answers].join(" . ");
  // The posting may supply names, such as a team or product, but never a number about him.
  const allowed = `${job.title} ${job.company} ${job.location} ${job.posting}`;
  return [...problems, ...unsupported(p.text, source, allowed, "what this paragraph is based on")];
}

/** Paragraph id to problems, for a cover letter. */
export function letterFlags(letter: Letter, job: Job, facts: Fact[], entries: Entry[]): Record<string, string[]> {
  const factById = new Map(facts.map((f) => [f.id, f]));
  const entryById = new Map(entries.map((e) => [e.id, e]));
  const out: Record<string, string[]> = {};
  for (const p of letter.paragraphs) {
    if (p.accepted || p.standard) continue;
    const problems = paragraphProblems(p, factById, entryById, letter, job);
    if (problems.length) out[p.id] = problems;
  }
  return out;
}

type Claim = { text: string; facts: string[]; notes: string; question: string };

function claimProblems(c: Claim, job: Job, facts: Fact[], entries: Entry[], what: string): string[] {
  const cited = c.facts.map((id) => facts.find((f) => f.id === id));
  const known = cited.filter((f) => f !== undefined);
  const problems: string[] = [];
  if (known.length < cited.length) problems.push("A fact behind this is no longer in your profile.");
  if (known.some((f) => !f.confirmed)) problems.push("You haven’t confirmed every fact behind this.");
  if (!c.notes && MOTIVE.test(c.text)) problems.push("This gives a reason or feeling that isn’t from your notes.");
  const source = [...known.map((f) => f.text), ...headings(known, new Map(entries.map((e) => [e.id, e]))), c.notes].join(" . ");
  return [...problems, ...unsupported(c.text, source, `${c.question} ${job.title} ${job.company} ${job.location} ${job.posting}`, `your profile facts or notes for ${what}`)];
}

/** Problems with an answer to an application question. */
export function replyFlags(r: Reply, job: Job, facts: Fact[], entries: Entry[]): string[] {
  if (r.accepted || !r.text) return [];
  if (!r.facts.length && !r.notes) return ["Nothing in your profile or your notes backs this up."];
  return claimProblems(r, job, facts, entries, "this answer");
}

/** Problems with notes for an interview question. Some questions are only about the employer, so no facts is fine. */
export function prepFlags(p: Prep, job: Job, facts: Fact[], entries: Entry[]): string[] {
  if (p.accepted) return [];
  return claimProblems({ ...p, text: [p.open, ...p.points].join(" . ") }, job, facts, entries, "these notes");
}
