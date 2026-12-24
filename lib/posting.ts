import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

/** A problem worded for the person using the app. */
export class LinkError extends Error {}

const TIMEOUT_MS = 20_000;
const MOST_REDIRECTS = 8;
const LONGEST_PAGE = 8_000_000;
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

export function toText(html: string): string {
  const plain = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|template|nav|footer|select|button)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/\s+/g, " ")
    .replace(/<li\b[^>]*>/gi, "\n- ")
    .replace(/<(br|\/?(p|div|section|article|h[1-6]|ul|ol|tr|table|header|main|dt|dd))\b[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, " ");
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
  for (const [, body] of html.matchAll(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script\s*>/gi))
    try {
      visit(JSON.parse(body.replace(/[\u0000-\u001f]+/g, " ")));
    } catch {} // A broken block is the same as no block.
  return found;
}

function describe(job: Json): string {
  // Some sites escape the description's HTML a second time.
  const raw = String(job.description ?? "");
  const body = toText(/<\w/.test(raw) ? raw : decode(raw));
  if (body.length < SHORTEST_DESCRIPTION) return "";
  const places = list(job.jobLocation).map((l) => {
    const a = isObject(l) ? l.address : null;
    return isObject(a) ? [a.addressLocality, a.addressRegion, isObject(a.addressCountry) ? a.addressCountry.name : a.addressCountry].map(words).filter(Boolean).join(", ") : words(a);
  });
  const until = words(job.validThrough).match(/^\d{4}-\d\d-\d\d/)?.[0];
  const top = [
    ["Job", words(job.title)],
    ["Company", words(isObject(job.hiringOrganization) ? job.hiringOrganization.name : job.hiringOrganization)],
    ["Location", [...new Set(places.filter(Boolean))].join("; ")],
    ["Contract", list(job.employmentType).map(words).join(", ").replaceAll("_", " ").toLowerCase()],
    ["Listed until", until ?? ""],
  ];
  return `${top.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join("\n")}\n\n${body}`;
}

const FORM = /<form\b[^>]*>[\s\S]*?<\/form\s*>/gi;
const OTHER_JOBS = /\n(similar|related|recommended|more) (jobs|roles|vacancies)\b|\npeople also viewed\b/i;

/** Text of part of a page, without the application form or other jobs, unless that leaves too little. */
function pageText(html: string): string {
  const noForm = toText(html.replace(FORM, " "));
  const text = noForm.length >= SHORTEST_PAGE ? noForm : toText(html);
  const end = text.slice(SHORTEST_PAGE).search(OTHER_JOBS);
  return end < 0 ? text : text.slice(0, SHORTEST_PAGE + end);
}

/** The job description in a web page, or null when the page doesn't seem to hold exactly one. */
export function findPosting(html: string): string | null {
  const jobs = listedJobs(html);
  if (jobs.length > 1) return null;
  const listed = jobs[0] && describe(jobs[0]);
  if (listed) return listed.slice(0, LONGEST_POSTING);

  const main = pageText(html.match(/<main\b[^>]*>([\s\S]*)<\/main\s*>/i)?.[1] ?? "");
  const text = main.length >= SHORTEST_PAGE ? main : pageText(html.match(/<body\b[^>]*>([\s\S]*)/i)?.[1] ?? html);
  if (text.length < SHORTEST_PAGE || JOB_WORDS.filter((w) => w.test(text)).length < ENOUGH_JOB_WORDS) return null;
  const title = toText(html.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1] ?? "");
  return `${title}\n\n${text}`.trim().slice(0, LONGEST_POSTING);
}

/** Addresses on this Mac, the home network, or reserved for special use. */
const PRIVATE = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3]] as const) PRIVATE.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [["::", 127], ["64:ff9b::", 96], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]] as const) PRIVATE.addSubnet(net, bits, "ipv6");
export const isPrivate = (ip: string) => PRIVATE.check(ip, isIP(ip) === 6 ? "ipv6" : "ipv4");

/** Opens a page, checking before every redirect that it leads to a public website and not to this Mac or its network. */
export async function openPublic(link: string): Promise<Response> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  let url = new URL(link);
  for (let i = 0; i <= MOST_REDIRECTS; i++) {
    if (!/^https?:$/.test(url.protocol)) throw new Error(`Not a web address: ${url.protocol}`);
    const found = await lookup(url.hostname.replace(/^\[|\]$/g, ""), { all: true });
    if (found.some((a) => isPrivate(a.address))) throw new Error(`${url.hostname} is not a public website`);
    const r = await fetch(url, {
      signal, cache: "no-store", redirect: "manual",
      headers: { "user-agent": "Mozilla/5.0 (compatible; Jobtrack)", accept: "text/html", "accept-language": "en-GB,en" },
    });
    const next = r.status >= 300 && r.status < 400 && r.headers.get("location");
    if (!next) return r;
    await r.body?.cancel();
    url = new URL(next, url);
  }
  throw new Error("Too many redirects");
}

/** Opens a link and returns the job description on it. No AI is involved. */
export async function readLink(link: string): Promise<string> {
  const paste = "Paste the job description below instead.";
  let r: Response;
  let html: string;
  try {
    r = await openPublic(link);
    html = r.ok && /html/i.test(r.headers.get("content-type") ?? "") ? await r.text() : "";
  } catch (e) {
    console.error(e);
    throw new LinkError(`That link didn’t open. ${paste}`);
  }
  if (r.status === 404 || r.status === 410) throw new LinkError(`That page doesn’t exist any more, so the job may have closed. If you have the description, paste it below.`);
  if (!r.ok) throw new LinkError(`That site won’t let Jobtrack read the page. ${paste}`);
  const posting = html && html.length <= LONGEST_PAGE ? findPosting(html) : null;
  if (!posting) throw new LinkError(`Jobtrack couldn’t find one job description on that page. ${paste}`);
  return posting;
}
