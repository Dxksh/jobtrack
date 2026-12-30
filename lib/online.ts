/**
 * The career-ops online job search: a free public catalogue of job postings, at https://github.com/career-ops-hq/career-ops.
 * It is sent search words, a country, the names of companies he picked and nothing else. It gives a title, employer, place and link, but no description.
 */

import { countryOf } from "./places.ts";

export type Search = { query: string; candidate_country?: string; employers?: string[]; per_employer?: number };
export const ONLINE = "career-ops online search";
/** A job as a source lists it. `ref` is the source's own name for it, and `from` is the source. A few sources give the whole posting too. */
export type Listed = { from: string; title: string; company: string; places: string[]; url: string; ref: string; type: string; pay: string; posted: string; posting?: string };

const ADDRESS = "https://mcp.career-ops.org/mcp";
const TIMEOUT_MS = 10_000;
/** The same limits its own app keeps to: 24 requests a check, with a gap. Two are left for asking which jobs have closed. */
export const MOST_REQUESTS = 22;
const GAP_MS = 1_100;
const PAGE_SIZE = 50;

type Json = { [key: string]: unknown };
type Request = { params: { name: string; arguments: Record<string, unknown> } };
export type Options = {
  send?: (request: Request) => Promise<{ status: number; body: unknown }>;
  wait?: () => Promise<void>;
  onProgress?: (done: number, total: number) => void;
};

async function post(request: Request): Promise<{ status: number; body: unknown }> {
  const r = await fetch(ADDRESS, {
    method: "POST", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { "content-type": "application/json", accept: "application/json", "mcp-protocol-version": "2025-06-18", "user-agent": "Mozilla/5.0 (compatible; Jobtrack)" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", ...request }),
  });
  return { status: r.status, body: r.ok ? await r.json() : null };
}
const pause = () => new Promise<void>((done) => setTimeout(done, GAP_MS));

const object = (v: unknown): Json => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Json) : {});
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** A reason to stop asking, worded for him. */
class Stop extends Error {}

async function ask(name: string, args: Record<string, unknown>, send: NonNullable<Options["send"]>): Promise<Json> {
  let reply: Awaited<ReturnType<typeof send>>;
  try {
    reply = await send({ params: { name, arguments: args } });
  } catch (e) {
    console.error(e);
    throw new Stop("The online job search couldn’t be reached.");
  }
  if (reply.status === 429) throw new Stop("The online job search has had too many requests for now.");
  const result = object(object(reply.body).result);
  const content = object(result.structuredContent);
  if (content.paused === true) throw new Stop("The online job search is paused for now.");
  if (reply.status !== 200 || result.isError === true || !Array.isArray(content.results)) throw new Stop("The online job search didn’t answer properly.");
  return content;
}

const pounds = (n: number) => `£${n.toLocaleString("en-GB")}`;
function payText(v: unknown): string {
  const s = object(v);
  const amounts = [...new Set([s.min, s.max].filter((n) => typeof n === "number" && n > 0) as number[])];
  if (!amounts.length || s.period !== "year") return "";
  const gbp = text(s.currency).toUpperCase() === "GBP";
  return `${amounts.map((n) => (gbp ? pounds(n) : `${text(s.currency)} ${n.toLocaleString("en-GB")}`)).join(" to ")} a year`;
}

function toListed(v: unknown): Listed | null {
  const c = object(v);
  const title = text(c.title);
  const url = URL.parse(text(c.url));
  if (!title || !url || !/^https?:$/.test(url.protocol) || c.listed === false) return null;
  const places = (Array.isArray(c.locations) ? c.locations : []).map(text).filter(Boolean);
  // A lone town that matched a search of the UK is in the UK, even one we wouldn't recognise.
  const inUk = c.candidate_match === "in" && places.length === 1 && countryOf(places[0]) === "unknown";
  return {
    from: ONLINE, title, company: text(object(c.employer).name), places: inUk ? [`${places[0]}, UK`] : places, url: url.href, ref: text(c.id),
    type: text(c.employment_type).replaceAll("_", " "), pay: payText(c.salary), posted: /^\d{4}-\d\d-\d\d/.exec(text(c.posted_on))?.[0] ?? "",
  };
}

/** Runs each search, then uses any requests left over for second pages. Stops at the first sign of trouble and keeps what it has. */
export async function searchOnline(searches: Search[], { send = post, wait = pause, onProgress }: Options = {}): Promise<{ jobs: Listed[]; error: string }> {
  const queue: (Search & { cursor?: string })[] = searches.slice(0, MOST_REQUESTS);
  const jobs = new Map<string, Listed>();
  let sent = 0;
  try {
    for (; sent < MOST_REQUESTS && queue.length; sent++) {
      const search = queue.shift()!;
      if (sent) await wait();
      const page = await ask("search_postings", { ...search, limit: PAGE_SIZE }, send);
      for (const job of (page.results as unknown[]).map(toListed)) if (job) jobs.set(job.ref || job.url, job);
      const cursor = text(page.next_cursor);
      if (cursor) queue.push({ ...search, cursor });
      onProgress?.(sent + 1, Math.min(MOST_REQUESTS, sent + 1 + queue.length));
    }
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    return { jobs: [...jobs.values()], error: e.message };
  }
  return { jobs: [...jobs.values()], error: "" };
}

/** Which of these jobs the service says have been taken down. One it doesn't know may still be open. */
export async function noLongerListed(refs: string[], { send = post, wait = pause }: Options = {}): Promise<Set<string>> {
  const gone = new Set<string>();
  for (let i = 0; i < Math.min(refs.length, 2 * PAGE_SIZE); i += PAGE_SIZE) {
    await wait();
    const page = await ask("get_postings", { ids: refs.slice(i, i + PAGE_SIZE) }, send);
    for (const c of (page.results as unknown[]).map(object)) if (object(c.listing).state === "not_listed") gone.add(text(c.id));
  }
  return gone;
}
