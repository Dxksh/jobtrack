import * as db from "./db.ts";
import { nameKey } from "./sponsors.ts";
import type { Company } from "./types.ts";

/** The companies he would most like to work for. */

type Named = Pick<Company, "name" | "also">;
export const namesOf = (c: Named) => [c.name, ...(c.also ?? [])];

/** Words that can follow a company's name without making it another company. */
const EXTRA = new Set("holdings international services company co corporation corp europe emea global united kingdom london bank digital technology technologies solutions consulting careers web aws and".split(" "));

/** "Goldman Sachs" is "Goldman Sachs International", but a one-word name such as "Wise" has to be nearly the whole name. */
export const isCompany = (c: Named, employer: string) => {
  const words = nameKey(employer).split(" ");
  return namesOf(c).some((name) => {
    const own = nameKey(name).split(" ");
    if (!own[0] || own.some((w, i) => w !== words[i])) return false;
    return own.length > 1 || words.slice(1).every((w) => EXTRA.has(w));
  });
};

/** One company a line, with any other names after commas. */
export const asLines = (companies: Company[]) => companies.filter((c) => c.on).map((c) => namesOf(c).join(", ")).join("\n");

/** Which of his companies have a careers site Jobtrack reads itself, and which it can only look for in the online search. */
export function coverage(companies: Company[]) {
  const on = companies.filter((c) => c.on);
  return { direct: on.filter((c) => c.boards?.length).length, searchOnly: on.filter((c) => !c.boards?.length).map((c) => c.name) };
}

/** Makes the list match what he typed. One he takes off is only switched off, so what is known about it is kept. */
export function followCompanies(lines: string[]) {
  const typed = lines.map((l) => l.split(",").map((n) => n.trim()).filter(Boolean))
    .filter(([name], i, all) => name && all.findIndex(([n]) => n && nameKey(n) === nameKey(name)) === i);
  const known = db.companies();
  const kept = new Set<string>();
  for (const [name, ...also] of typed) {
    const old = known.find((c) => nameKey(c.name) === nameKey(name));
    if (old) db.updateCompany(old.id, { name, also, on: true });
    kept.add(old?.id ?? db.addCompany({ name, also, sponsor: null, on: true, rules: [] }));
  }
  for (const c of known) if (c.on && !kept.has(c.id)) db.updateCompany(c.id, { on: false });
}
