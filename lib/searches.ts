import { countryOf } from "./places.ts";
import { MOST_REQUESTS, type Search } from "./online.ts";
import type { JobKind, Wants } from "./types.ts";

/**
 * Turns what he is looking for into short searches. Every word of a search has to be in the job's title, employer or place,
 * and "*" stands for any ending, so several short searches find more than one long one.
 */
const BY_ROLE: [RegExp, string[]][] = [
  [/\bconsult/i, ["graduate consult*", "junior consult*", "associate consultant"]],
  [/software|programmer|developer|web|back.?end|front.?end|full.?stack/i, ["graduate software", "junior software", "junior developer", "associate software engineer"]],
  [/\b(ai|artificial intelligence|machine learning|ml)\b/i, ["graduate AI", "junior AI", "AI engineer"]],
  [/\bproduct\b/i, ["product analyst", "graduate product", "product development"]],
  [/\b(financ\w+|quant\w*|trading|invest\w+|banking)\b/i, ["graduate quant*", "graduate finance", "quantitative analyst"]],
  [/\b(data|analytics)\b/i, ["graduate data", "junior data", "data analyst"]],
  [/business analy/i, ["junior business analyst", "graduate business analyst"]],
  [/\b(mobile|ios|android)\b/i, ["junior mobile", "graduate mobile"]],
  [/\b(consult\w*|software|technology|it|digital)\b/i, ["graduate technology", "graduate digital", "technology analyst"]],
];
const BY_KIND: [JobKind, string[]][] = [
  ["scheme", ["graduate program*", "graduate scheme", "analyst program*", "graduate analyst", "early career*"]],
  ["internship", ["off cycle", "internship 2027"]],
];
const ABROAD = ["graduate", "junior", "analyst"];

/** The first search of every group, then the second of every group, so a limit cuts the least useful ones. */
const takeTurns = (groups: string[][]) =>
  Array.from({ length: Math.max(0, ...groups.map((g) => g.length)) }, (_, i) => groups.flatMap((g) => g[i] ?? [])).flat();

const NAMES_A_SEARCH = 10;
const JOBS_A_COMPANY = 5;
/** Asks for schemes at the companies he picked by name, ten at a time. */
function atCompanies(names: string[]): Search[] {
  const tens = Array.from({ length: Math.ceil(names.length / NAMES_A_SEARCH) }, (_, i) => names.slice(i * NAMES_A_SEARCH, (i + 1) * NAMES_A_SEARCH));
  return ["graduate*", "program*"].flatMap((query) => tens.map((employers) => ({ query, employers, candidate_country: "GB", per_employer: JOBS_A_COMPANY }))).slice(0, MOST_REQUESTS / 2);
}

export function searchesFor(wants: Wants, companies: string[] = [], year = new Date().getFullYear()): Search[] {
  const remote = (p: string) => /\bremote\b/i.test(p);
  const uk = wants.places.some((p) => countryOf(p) === "uk" || /\b(rest|other|elsewhere)\b/i.test(p));
  const abroad = wants.places.filter((p) => !remote(p) && countryOf(p) === "abroad");
  const roles = BY_ROLE.filter(([typed]) => wants.roles.some((r) => typed.test(r))).map(([, list]) => list);
  const own = wants.roles.filter((r) => !BY_ROLE.some(([typed]) => typed.test(r))).map((r) => r.replace(/[^\p{L}\p{N}+# ]+/gu, " ").trim()).filter(Boolean);
  const kinds = BY_KIND.filter(([kind]) => wants.kinds.includes(kind)).map(([, list]) => list.map((q) => q.replace("2027", String(year + 1))));

  const cities = abroad.flatMap((city) => ABROAD.map((q) => ({ query: `${q} ${city}` })));
  const anywhere = wants.places.some((p) => remote(p) && countryOf(p) !== "uk") ? [{ query: "junior software remote" }, { query: "graduate remote" }] : [];
  const home = uk ? [...new Set([...takeTurns(kinds), ...own, ...takeTurns(roles)])].map((query) => ({ query, candidate_country: "GB" })) : [];
  const named = uk ? atCompanies(companies) : [];
  const extra = [...cities, ...anywhere].slice(0, uk ? MOST_REQUESTS / 4 : MOST_REQUESTS);
  return [...named, ...home.slice(0, MOST_REQUESTS - named.length - extra.length), ...extra];
}
