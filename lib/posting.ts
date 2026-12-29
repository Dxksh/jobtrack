import { lookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { createGunzip } from "node:zlib";
import { feedOf, greenhouseLookup, type Feed } from "./boards.ts";
import { saysClosed } from "./wording.ts";

export type LinkProblem = "gone" | "busy" | "refused" | "unreachable" | "unreadable";
/** A problem worded for the person using the app. */
export class LinkError extends Error {
  problem: LinkProblem;
  constructor(message: string, problem: LinkProblem) {
    super(message);
    this.problem = problem;
  }
}

const TIMEOUT_MS = 20_000;
const MOST_REDIRECTS = 8;
const LONGEST_PAGE = 8_000_000;
/** A company can list thousands of jobs in one answer. */
const LONGEST_LIST = 40_000_000;
/** Keeps a page full of clutter from using up Claude's limit. */
const LONGEST_POSTING = 30_000;
const SHORTEST_DESCRIPTION = 200;
const SHORTEST_PAGE = 800;
const JOB_WORDS = [
  /\bresponsib/i, /\brequire(d|ments)\b/i, /\bexperience\b/i, /\bskills\b/i, /\bqualific/i, /\bsalary\b/i, /\bapply\b/i,
  /\bbenefits\b/i, /\bcandidates?\b/i, /\byou(’|'| wi)ll\b/i, /\bthe role\b/i, /\babout you\b/i,
];
const ENOUGH_JOB_WORDS = 4;

/** The address, when what he pasted is a link and nothing else. */
export function asLink(pasted: string): string | null {
  const s = pasted.trim();
  if (/\s/.test(s) || !/^(https?:\/\/|www\.|[a-z0-9-]+(\.[a-z0-9-]+)+\/)/i.test(s)) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  // LinkedIn's search pages need a login, but the job they show also has a public page.
  const linkedIn = /(^|\.)linkedin\.com$/.test(url.hostname) && url.searchParams.get("currentJobId");
  return linkedIn && /^\d+$/.test(linkedIn) ? `https://www.linkedin.com/jobs/view/${linkedIn}` : url.href;
}

const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", pound: "£", euro: "€", ndash: "–", mdash: "—",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", bull: "•", middot: "·", hellip: "…", eacute: "é", copy: "©", reg: "®", trade: "™",
};
const decode = (s: string) =>
  s.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z]+));/gi, (all, hex, dec, name) => {
    if (name) return NAMED[name.toLowerCase()] ?? all;
    const code = parseInt(hex ?? dec, hex ? 16 : 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });

type Block = { start: number; end: number; open: string; body: string };

/** Finds each <tag>…</tag>. Reads the page once, so a page made to be slow to read can't freeze the app. */
function* blocks(html: string, tags: string): Generator<Block> {
  const opening = new RegExp(`<(${tags})\\b[^<>]*>`, "gi");
  const unclosed = new Set<string>();
  for (let m = opening.exec(html); m; m = opening.exec(html)) {
    const tag = m[1].toLowerCase();
    if (unclosed.has(tag)) continue;
    const closing = new RegExp(`</${tag}\\s*>`, "gi");
    closing.lastIndex = opening.lastIndex;
    const close = closing.exec(html);
    if (!close) {
      unclosed.add(tag);
      continue;
    }
    yield { start: m.index, end: closing.lastIndex, open: m[0], body: html.slice(opening.lastIndex, close.index) };
    opening.lastIndex = closing.lastIndex;
  }
}

function without(html: string, tags: string): string {
  let kept = "";
  let from = 0;
  for (const b of blocks(html, tags)) {
    kept += `${html.slice(from, b.start)} `;
    from = b.end;
  }
  return kept + html.slice(from);
}

function withoutComments(html: string): string {
  let kept = "";
  let from = 0;
  for (let at = html.indexOf("<!--"); at >= 0; at = html.indexOf("<!--", from)) {
    const end = html.indexOf("-->", at + 4);
    if (end < 0) break;
    kept += `${html.slice(from, at)} `;
    from = end + 3;
  }
  return kept + html.slice(from);
}

export function toText(html: string): string {
  const plain = without(withoutComments(html), "script|style|noscript|svg|template|nav|footer|select|button")
    .replace(/\s+/g, " ")
    .replace(/<li\b[^<>]*>/gi, "\n- ")
    .replace(/<(br|\/?(p|div|section|article|h[1-6]|ul|ol|tr|table|header|main|dt|dd))\b[^<>]*>/gi, "\n")
    .replace(/<[^<>]*>/g, " ");
  return decode(plain).replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/-\n+/g, "- ").replace(/\n{3,}/g, "\n\n").trim();
}

type Json = { [key: string]: unknown };
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
const words = (v: unknown) => (typeof v === "string" ? toText(v) : "");

/** Many job sites describe the job in a standard hidden block, meant for search engines. */
function listedJobs(html: string): Json[] {
  const found: Json[] = [];
  const visit = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(visit);
    else if (isObject(v)) {
      if (list(v["@type"]).includes("JobPosting")) found.push(v);
      else visit(v["@graph"]);
    }
  };
  for (const { open, body } of blocks(html, "script"))
    if (/application\/ld\+json/i.test(open)) try {
      visit(JSON.parse(body.replace(/[\u0000-\u001f]+/g, " ")));
    } catch {} // A broken block is the same as no block.
  return found;
}

/** Some sites escape the description's HTML a second time. */
const bodyText = (html: string) => toText(/<\w/.test(html) ? html : decode(html));

function describe(job: Json): string {
  const body = bodyText(String(job.description ?? ""));
  if (body.length < SHORTEST_DESCRIPTION) return "";
  const places = list(job.jobLocation).map((l) => {
    const a = isObject(l) ? l.address : null;
    return isObject(a) ? [a.addressLocality, a.addressRegion, isObject(a.addressCountry) ? a.addressCountry.name : a.addressCountry].map(words).filter(Boolean).join(", ") : words(a);
  });
  const until = words(job.validThrough).match(/^\d{4}-\d\d-\d\d/)?.[0];
  return withDetails([
    ["Job", words(job.title)],
    ["Company", words(isObject(job.hiringOrganization) ? job.hiringOrganization.name : job.hiringOrganization)],
    ["Location", [...new Set(places.filter(Boolean))].join("; ")],
    ["Contract", list(job.employmentType).map(words).join(", ").replaceAll("_", " ").toLowerCase()],
    ["Listed until", until ?? ""],
  ], body);
}
const withDetails = (top: [string, string][], body: string) => `${top.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join("\n")}\n\n${body}`;

const OTHER_JOBS = /\n(similar|related|recommended|more) (jobs|roles|vacancies)\b|\npeople also viewed\b/i;

/** Text of part of a page, without the application form or other jobs, unless that leaves too little. */
function pageText(html: string): string {
  const noForm = toText(without(html, "form"));
  const text = noForm.length >= SHORTEST_PAGE ? noForm : toText(html);
  const end = text.slice(SHORTEST_PAGE).search(OTHER_JOBS);
  return end < 0 ? text : text.slice(0, SHORTEST_PAGE + end);
}

const inside = (html: string, tag: string) => blocks(html, tag).next().value?.body ?? "";

/** The job description in a web page, or null when the page doesn't seem to hold exactly one. */
export function findPosting(html: string): string | null {
  const jobs = listedJobs(html);
  if (jobs.length > 1) return null;
  const listed = jobs[0] && describe(jobs[0]);
  if (listed) return listed.slice(0, LONGEST_POSTING);

  const main = pageText(inside(html, "main"));
  const text = main.length >= SHORTEST_PAGE ? main : pageText(html.slice(Math.max(0, html.search(/<body\b/i))));
  if (text.length < SHORTEST_PAGE || JOB_WORDS.filter((w) => w.test(text)).length < ENOUGH_JOB_WORDS) return null;
  const title = toText(inside(html, "title"));
  return `${title}\n\n${text}`.trim().slice(0, LONGEST_POSTING);
}

/** Addresses on this Mac, the home network, or reserved for special use. */
const PRIVATE = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3]] as const) PRIVATE.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [["::", 127], ["64:ff9b::", 96], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]] as const) PRIVATE.addSubnet(net, bits, "ipv6");
export const isPrivate = (ip: string) => PRIVATE.check(ip, isIP(ip) === 6 ? "ipv6" : "ipv4");

/** Checks the very address that is then connected to, so a site can't pass the check and then switch. */
const publicLookup: LookupFunction = (host, options, done) =>
  lookup(host, { ...options, all: true }, (e, found) => {
    if (e) return done(e, "", 0);
    if (!found.length || found.some((a) => isPrivate(a.address))) return done(new Error(`${host} is not a public website`), "", 0);
    if (options.all) done(null, found);
    else done(null, found[0].address, found[0].family);
  });

export type Page = { status: number; location: string; html: string };

/** Reads one page over the network, giving up as soon as it proves too long. With `send`, it is sent that first, and with `data` it is asked for data and not a page. */
function get(url: URL, signal: AbortSignal, { send = "", data = false, longest = LONGEST_PAGE } = {}): Promise<Page> {
  return new Promise((resolve, reject) => {
    const request = (url.protocol === "https:" ? https : http).request(url, {
      signal, lookup: publicLookup, method: send ? "POST" : "GET",
      headers: {
        "user-agent": "Mozilla/5.0 (compatible; Jobtrack)", accept: data ? "application/json" : "text/html, application/json", "accept-language": "en-GB,en", "accept-encoding": "gzip",
        ...(send && { "content-type": "application/json", "content-length": Buffer.byteLength(send) }),
      },
    }, (r) => {
      const page = { status: r.statusCode ?? 0, location: r.headers.location ?? "", html: "" };
      const type = r.headers["content-type"] ?? "";
      // Workday explains a refusal in the answer itself.
      if (!(page.status === 200 && /html|json/i.test(type)) && !(page.status === 403 && /json/i.test(type))) {
        r.destroy();
        return resolve(page);
      }
      const body = r.headers["content-encoding"] === "gzip" ? r.pipe(createGunzip()) : r;
      const chunks: Buffer[] = [];
      let size = 0;
      const stop = (e: Error) => {
        request.destroy();
        body.destroy();
        reject(e);
      };
      r.on("error", stop);
      body.on("error", stop);
      body.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > longest) stop(new Error("The page is too long"));
        else chunks.push(chunk);
      });
      body.on("end", () => resolve({ ...page, html: Buffer.concat(chunks).toString("utf8") }));
    });
    request.on("error", reject);
    request.end(send);
  });
}

/** Asks a public website for data, or for a web page as text. It isn't followed anywhere else. */
export async function askPublic({ url, body }: { url: string; body?: unknown }): Promise<{ status: number; body: unknown }> {
  const to = new URL(url);
  if (to.protocol !== "https:" || isIP(to.hostname.replace(/^\[|\]$/g, ""))) throw new Error(`Not a public website: ${to.host}`);
  const page = await get(to, AbortSignal.timeout(TIMEOUT_MS), { send: body === undefined ? "" : JSON.stringify(body), data: body !== undefined, longest: LONGEST_LIST });
  return { status: page.status, body: /^\s*[{[]/.test(page.html) ? JSON.parse(page.html) : page.html };
}

/** Opens a page and follows its redirects, but only ever to public websites, never to this Mac or its network. */
export async function openPublic(link: string, read: (url: URL, signal: AbortSignal) => Promise<Page> = get): Promise<Page & { url: string }> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let url = new URL(link);
  for (let i = 0; i <= MOST_REDIRECTS; i++) {
    if (!/^https?:$/.test(url.protocol)) throw new Error(`Not a web address: ${url.protocol}`);
    // A bare IP address is connected to without a lookup, so it is checked here.
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (isIP(host) && isPrivate(host)) throw new Error(`${host} is not a public website`);
    const page = await read(url, signal);
    if (page.status < 300 || page.status >= 400 || !page.location) return { ...page, url: url.href };
    url = new URL(page.location, url);
  }
  throw new Error("Too many redirects");
}

type Open = (link: string, data?: boolean) => ReturnType<typeof openPublic>;
const openLink: Open = (link, data) => openPublic(link, (url, signal) => get(url, signal, { data }));
const PASTE = "Paste the job description below instead.";

/** Opens a page, turning anything that stops us reading it into a problem he can act on. */
async function visit(link: string, open: Open, data = false) {
  try {
    return await open(link, data);
  } catch (e) {
    console.error(e);
    throw new LinkError(`That link didn’t open. ${PASTE}`, "unreachable");
  }
}
const gone = () => new LinkError("That page doesn’t exist any more, so the job may have closed. If you have the description, paste it below.", "gone");
const refused = (status: number) => status === 429
  ? new LinkError("That site says it’s had too many requests. Try again in a few minutes, or paste the job description below.", "busy")
  : new LinkError(`That site won’t let Jobtrack read the page. ${PASTE}`, "refused");

/** The job as its careers system publishes it, or null when that doesn't settle anything. */
async function readFeed(feed: Feed, open: Open): Promise<string | null> {
  const { status, html } = await visit(feed.url, open, true);
  let body: unknown = null;
  try {
    body = JSON.parse(html);
  } catch {} // Not data, so only the status counts.
  const job = feed.read(status, body);
  if (job === "gone") throw gone();
  if (!job && [401, 403, 429].includes(status)) throw refused(status);
  const description = job ? job.html.map(bodyText).join("\n\n") : "";
  if (!job || description.length < SHORTEST_DESCRIPTION) return null;
  return withDetails([["Job", toText(job.title)], ["Location", job.places.map(toText).join("; ")], ["Contract", toText(job.contract)], ["Listed until", job.until]], description).slice(0, LONGEST_POSTING);
}

/** Opens a link and returns the job description on it. No AI is involved. */
export async function readLink(link: string, open: Open = openLink): Promise<string> {
  const feed = feedOf(link);
  const published = feed && (await readFeed(feed, open));
  if (published) return published;

  const page = await visit(link, open);
  // Greenhouse sends a closed job to the company's job list, with this on the end.
  if (page.status === 404 || page.status === 410 || new URL(page.url).searchParams.get("error") === "true") throw gone();
  if (page.status !== 200) throw refused(page.status);
  const posting = page.html && findPosting(page.html);
  if (posting) return posting;
  if (saysClosed(toText(page.html).slice(0, LONGEST_POSTING))) throw gone();

  // A short link, or a company's own page, can still lead to where the job is published.
  const lookup = greenhouseLookup(link);
  const next = feedOf(page.url) ?? (lookup && feedOf((await visit(lookup, open)).url));
  const found = next && next.url !== feed?.url && (await readFeed(next, open));
  if (found) return found;
  throw new LinkError(`Jobtrack couldn’t find one job description on that page. ${PASTE}`, "unreadable");
}
