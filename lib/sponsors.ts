export type Sponsor = { name: string; town: string };
export type SponsorMatch = { match: Sponsor | null; close: Sponsor[] };

const MAX_CLOSE = 4;
const LEGAL_WORDS = new Set(["ltd", "limited", "plc", "llp", "lp", "inc", "uk", "group", "the"]);

/** A company name without the parts people leave out, so "Acme (UK) Ltd." and "ACME" are equal. */
export function nameKey(name: string): string {
  const words = name.normalize("NFKD").replace(/[\u0300-\u036f'’.]/g, "").toLowerCase().replace(/&/g, " and ").split(/[^a-z0-9]+/).filter(Boolean);
  const kept = words.filter((w) => !LEGAL_WORDS.has(w));
  return (kept.length ? kept : words).join(" ");
}

/** "Acme Ltd T/A Bright Cafe" is known by either name. */
const keysOf = (name: string) => name.split(/\bt\/a\b|\btrading as\b/i).map(nameKey).filter(Boolean);

function csvRow(line: string): string[] {
  return [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => (m[1]?.replaceAll('""', '"') ?? m[2] ?? "").trim());
}

/** Companies that can sponsor someone new for a Skilled Worker visa. A B rating means they can't until they get back to an A. */
export function parseRegister(csv: string): Sponsor[] {
  const [head, ...rows] = csv.replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean).map(csvRow);
  const col = (name: string) => {
    const i = head?.indexOf(name) ?? -1;
    if (i < 0) throw new Error(`The sponsor register has no “${name}” column any more.`);
    return i;
  };
  const [name, town, rating, route] = ["Organisation Name", "Town/City", "Type & Rating", "Route"].map(col);
  const found = new Map<string, Sponsor>();
  for (const r of rows)
    if (r[route] === "Skilled Worker" && !/\bB rating/i.test(r[rating])) found.set(`${r[name]}|${r[town]}`, { name: r[name], town: r[town] });
  return [...found.values()];
}

/** Counts an exact trading name as this far from the name asked for, so a company's own near names come first. */
const TRADING_NAME = 1.5;

type Index = { keys: string[][]; byWord: Map<string, number[]> };
const indexes = new WeakMap<Sponsor[], Index>();
/** The register has over 100,000 names, so its words are looked up rather than read through each time. */
function indexOf(sponsors: Sponsor[]): Index {
  const made = indexes.get(sponsors);
  if (made) return made;
  const index: Index = { keys: sponsors.map((s) => keysOf(s.name)), byWord: new Map() };
  index.keys.forEach((keys, i) => {
    for (const word of new Set(keys.flatMap((k) => k.split(" ")))) {
      const list = index.byWord.get(word);
      if (list) list.push(i);
      else index.byWord.set(word, [i]);
    }
  });
  indexes.set(sponsors, index);
  return index;
}

/** Only a company's own exact name counts as a match. Trading names and near names are offered for him to pick from. */
export function findSponsor(company: string, sponsors: Sponsor[]): SponsorMatch {
  const wanted = nameKey(company);
  if (!wanted) return { match: null, close: [] };
  const size = wanted.split(" ").length;
  const close: { sponsor: Sponsor; apart: number }[] = [];
  const { keys, byWord } = indexOf(sponsors);
  // Every name that could match has the first word of the one asked for.
  for (const i of byWord.get(wanted.split(" ")[0]) ?? []) {
    const sponsor = sponsors[i];
    const [own, ...trading] = keys[i];
    if (own === wanted) return { match: sponsor, close: [] };
    const apart = Math.min(...[own, ...trading].map((key) => (key === wanted ? TRADING_NAME : distance(key, wanted, size))));
    if (apart < Infinity) close.push({ sponsor, apart });
  }
  return { match: null, close: close.sort((a, b) => a.apart - b.apart).slice(0, MAX_CLOSE).map((c) => c.sponsor) };
}

/** How many words apart two names are, or Infinity when neither contains the other. */
function distance(key: string, wanted: string, size: number): number {
  const theirs = key.split(" ").length;
  const longer = ` ${key} `.includes(` ${wanted} `);
  const shorter = wanted.startsWith(`${key} `) && theirs * 2 >= size;
  return longer || shorter ? Math.abs(theirs - size) + (key.startsWith(wanted) || shorter ? 0 : 1) : Infinity;
}
