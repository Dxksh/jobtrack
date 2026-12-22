import { existsSync, readFileSync, statSync } from "node:fs";
import { mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { daysBetween, today } from "./dates.ts";
import { dataDir } from "./db.ts";
import { parseRegister, type Sponsor } from "./sponsors.ts";

const PAGE = "https://www.gov.uk/government/publications/register-of-licensed-sponsors-workers";
const FILE = path.join(dataDir, "sponsors.json");
const MAX_AGE_DAYS = 7;
const TIMEOUT_MS = 60_000;
/** The real list has over 100,000. Far fewer means the file changed shape, so the old copy is kept. */
const FEWEST = 10_000;

export type Register = { date: string; sponsors: Sponsor[] };

let loaded: { at: number; register: Register } | null = null;

export function register(): Register | null {
  if (!existsSync(FILE)) return null;
  const at = statSync(FILE).mtimeMs;
  if (loaded?.at !== at) loaded = { at, register: JSON.parse(readFileSync(FILE, "utf8")) };
  return loaded.register;
}

async function fetchText(url: string) {
  const r = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  if (!r.ok) throw new Error(`GOV.UK answered ${r.status} for ${url}`);
  return r.text();
}

/** Downloads the government's list when there is no copy, or the copy is over a week old. */
export async function refreshRegister(): Promise<void> {
  const have = register();
  if (have && daysBetween(have.date, today()) <= MAX_AGE_DAYS) return;
  // The file's address changes with every release, so it is read from the page.
  const link = (await fetchText(PAGE)).match(/https:\/\/assets\.publishing\.service\.gov\.uk\/[^"\s]+\.csv/)?.[0];
  if (!link) throw new Error("The sponsor register link wasn’t on its GOV.UK page.");
  const sponsors = parseRegister(await fetchText(link));
  if (sponsors.length < FEWEST) throw new Error(`The sponsor register only had ${sponsors.length} companies in it.`);
  await mkdir(dataDir, { recursive: true, mode: 0o700 });
  await writeFile(`${FILE}.new`, JSON.stringify({ date: today(), sponsors } satisfies Register), { mode: 0o600 });
  await rename(`${FILE}.new`, FILE);
}
