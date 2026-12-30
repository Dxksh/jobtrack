import type { Listed } from "./online.ts";
import { countryOf } from "./places.ts";
import type { Wants } from "./types.ts";

/**
 * Searches LinkedIn's public job pages through a tool on Apify, https://apify.com/valig/linkedin-jobs-scraper, with his own Apify key.
 * It is sent search words, places, the names of companies he picked and the numbers of LinkedIn jobs already found. No LinkedIn login is involved.
 */

export const LINKEDIN = "LinkedIn";
export type LinkedInSearch = { keywords: string; location: string; companyName?: string[] };

/** At $0.40 for 1,000 jobs, a full day costs about 9 cents, which stays inside the $5 a month Apify gives free. */
const MOST_JOBS = 200;
const MOST_SEARCHES = 8;
const MOST_COMPANIES = 25;
/** Stops a search if the tool's price ever goes up. */
const MOST_DOLLARS_A_SEARCH = 0.04;
const AT_ONCE = 3;
const TOOL_SECONDS = 240;
const WAIT_SECONDS = 50;
const MOST_WAITS = 6;
const MOST_SKIPPED = 500;
const LONGEST_ANSWER = 10_000_000;
const LONGEST_TEXT = 30_000;
const LONGEST_NAME = 300;

const BY_ROLE: [RegExp, string][] = [
  [/software|programmer|developer|web|back.?end|front.?end|full.?stack/i, "graduate software engineer"],
  [/\bconsult/i, "graduate technology consultant"],
  [/\b(ai|artificial intelligence|machine learning|ml)\b/i, "graduate AI engineer"],
  [/\b(data|analytics|business analy\w*)\b/i, "graduate data analyst"],
  [/\barchitect|\benterprise\b/i, "graduate enterprise architecture"],
  [/\bproduct\b/i, "graduate product analyst"],
];
/** Titles nobody searching for these would want. They're left out before they cost anything. */
const NOT_THESE = ["senior", "principal", "head of", "recruitment", "sales", "customer service", "retail", "personal banker", "nurse", "teacher"];

/** `companies` are the ones he picked that Jobtrack can't read itself. */
export function linkedInSearches(wants: Wants, companies: string[]): LinkedInSearch[] {
  const uk = wants.places.some((p) => countryOf(p) === "uk" || /\b(rest|other|elsewhere)\b/i.test(p));
  const abroad = wants.places.filter((p) => countryOf(p) === "abroad" && !/\bremote\b/i.test(p));
  const known = BY_ROLE.filter(([typed]) => wants.roles.some((r) => typed.test(r))).map(([, words]) => words);
  const roles = known.length ? known : wants.roles.slice(0, 3).map((r) => `graduate ${r}`);
  return [
    ...(uk && companies.length ? [{ keywords: "graduate", location: "United Kingdom", companyName: companies.slice(0, MOST_COMPANIES) }] : []),
    ...abroad.slice(0, uk ? 1 : 3).map((location) => ({ keywords: roles[0], location })),
    ...(uk ? roles.map((keywords) => ({ keywords, location: "United Kingdom" })) : []),
  ].slice(0, MOST_SEARCHES);
}

type Answer = { status: number; body: unknown };
export type Ask = (path: string, input?: object) => Promise<Answer>;

async function askApify(path: string, input?: object): Promise<Answer> {
  const r = await fetch(`https://api.apify.com/v2/${path}`, {
    method: input ? "POST" : "GET", redirect: "error", cache: "no-store", signal: AbortSignal.timeout((WAIT_SECONDS + 20) * 1000),
    headers: { authorization: `Bearer ${process.env.APIFY_TOKEN}`, "content-type": "application/json", "user-agent": "Mozilla/5.0 (compatible; Jobtrack)" },
    ...(input && { body: JSON.stringify(input) }),
  });
  const text = await r.text();
  if (text.length > LONGEST_ANSWER) throw new Error("Apify sent too much");
  return { status: r.status, body: JSON.parse(text) };
}

const object = (v: unknown) => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const text = (v: unknown, most = LONGEST_NAME) => (typeof v === "string" ? v.trim().slice(0, most) : "");

/** A reason to stop, worded for him. */
class Stop extends Error {}
const KEY = "Apify didn’t accept your key, so LinkedIn wasn’t searched. Check APIFY_TOKEN in the .env.local file.";
const SPENT = "This month’s free Apify credit has run out, so LinkedIn wasn’t searched. It starts again when Apify renews it.";
const FAILED = "LinkedIn couldn’t be searched through Apify this time.";

function checked({ status, body }: Answer): unknown {
  if (status >= 200 && status < 300) return body;
  const { type, message } = object(object(body).error);
  if (status === 402 || /usage|limit-exceeded|credit|not-enough/i.test(`${type} ${message}`)) throw new Stop(SPENT);
  if (status === 401 || status === 403) throw new Stop(KEY);
  console.error("Apify", status, type);
  throw new Stop(FAILED);
}

function toListed(v: unknown): Listed | null {
  const j = object(v);
  const id = /^\d{5,20}$/.exec(text(j.id))?.[0];
  const title = text(j.title);
  const company = text(j.companyName);
  if (!id || !title || !company) return null;
  const yearly = [...text(j.salary).matchAll(/£([\d,]+)(?:\.\d+)?\/yr/g)].map((m) => `£${m[1]}`);
  const description = text(j.description, LONGEST_TEXT);
  return {
    from: LINKEDIN, title, company, places: [text(j.location)].filter(Boolean), url: `https://www.linkedin.com/jobs/view/${id}`, ref: `linkedin-${id}`,
    type: text(j.contractType), pay: yearly.length ? `${[...new Set(yearly)].join(" to ")} a year` : "", posted: /^\d{4}-\d\d-\d\d/.exec(text(j.postedDate))?.[0] ?? "",
    ...(description && { posting: `${title}\n\n${description}` }),
  };
}

/** Runs the searches, a few at once, and keeps what worked. `skip` holds references already found, and `hours` is how far back to look. */
export async function searchLinkedIn(searches: LinkedInSearch[], { skip = [] as string[], hours = 168, ask = askApify as Ask, onProgress = (() => {}) as (done: number, total: number) => void } = {}): Promise<{ jobs: Listed[]; error: string }> {
  const jobs = new Map<string, Listed>();
  const limit = Math.floor(MOST_JOBS / Math.max(1, searches.length));
  const queue = [...searches];
  let error = "";
  let done = 0;
  const run = async (search: LinkedInSearch) => {
    const input = { ...search, urlParam: [{ key: "f_TPR", value: `r${Math.ceil(hours) * 3600}` }], limit, titleExclude: NOT_THESE, skipJobId: skip.map((r) => r.replace("linkedin-", "")).slice(-MOST_SKIPPED) };
    let job = object(object(checked(await ask(`acts/valig~linkedin-jobs-scraper/runs?maxItems=${limit}&maxTotalChargeUsd=${MOST_DOLLARS_A_SEARCH}&timeout=${TOOL_SECONDS}&waitForFinish=${WAIT_SECONDS}`, input))).data);
    const path = (v: unknown) => /^\w+$/.exec(text(v))?.[0] ?? "";
    for (let i = 0; i < MOST_WAITS && (job.status === "READY" || job.status === "RUNNING"); i++) job = object(object(checked(await ask(`actor-runs/${path(job.id)}?waitForFinish=${WAIT_SECONDS}`))).data);
    if (!path(job.defaultDatasetId)) throw new Stop(FAILED);
    // One that ran out of time still has the jobs it had found.
    const found = checked(await ask(`datasets/${path(job.defaultDatasetId)}/items?format=json&clean=true&limit=${limit}`));
    for (const j of (Array.isArray(found) ? found : []).slice(0, limit).map(toListed)) if (j) jobs.set(j.ref, j);
    if (job.status !== "SUCCEEDED") throw new Stop(FAILED);
  };
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let search = queue.shift(); search; search = queue.shift()) {
      try {
        await run(search);
      } catch (e) {
        if (!(e instanceof Stop)) console.error(e);
        error = e instanceof Stop ? e.message : FAILED;
        // A bad key or no credit left will be the same for the rest.
        if (error !== FAILED) queue.length = 0;
      }
      onProgress(++done, searches.length);
    }
  }));
  return { jobs: [...jobs.values()], error };
}
