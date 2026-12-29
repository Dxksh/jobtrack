export type Draft = { question: string; answer: string };

/** Splits pasted text at each line that ends in a question mark. */
export function splitAnswers(text: string): Draft[] {
  const out: Draft[] = [];
  for (const line of text.split(/\r?\n/)) {
    const last = out.at(-1);
    if (/\?\s*$/.test(line)) out.push({ question: line.trim(), answer: "" });
    else if (last) last.answer += `${line}\n`;
    else if (line.trim()) out.push({ question: "", answer: `${line}\n` });
  }
  return out.map((d) => ({ ...d, answer: d.answer.trim() }));
}

const short = (company: string) => company.replace(/[\s,]+(ltd|limited|plc|llp|inc|uk)\.?$/gi, "").trim();
const mentions = (text: string, name: string) =>
  name !== "" && new RegExp(`(?<![\\p{L}\\d])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\d])`, "u").test(text);

/** A tracked company named in this answer, other than the one being applied to. */
export function namesAnother(text: string, companies: string[], current = ""): string | undefined {
  const own = short(current).toLowerCase();
  return companies.map(short).find((c) => c.toLowerCase() !== own && mentions(text, c));
}

/** True for an answer that only says no, so there is nothing to keep as a fact. */
export const isPlainNo = (text: string) => /^(?:no(?:pe)?(?:[, ]+(?:never|not really|sorry|i haven['’]t))?|never|not really|none|n\/?a)[.!\s]*$/i.test(text.trim());
