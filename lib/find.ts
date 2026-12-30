import { now, shortDay, today, daysBetween } from "./dates.ts";
import * as db from "./db.ts";
import { siteOf } from "./boards.ts";
import { coverage, isCompany, namesOf } from "./companies.ts";
import { graduationYear, judge, type About, type Judged, type Warning } from "./match.ts";
import { CAREERS_SITE, readListings } from "./listings.ts";
import { LINKEDIN, linkedInSearches, searchLinkedIn } from "./linkedin.ts";
import { noLongerListed, ONLINE, searchOnline, type Listed } from "./online.ts";
import { countryOf, placeOf } from "./places.ts";
import { askPublic, LinkError, readLink } from "./posting.ts";
import { byBest, label, preferences, profile, type OnRegister } from "./rate.ts";
import { profileVersion, readJobs, type ToRead } from "./reading.ts";
import { refreshRegister, register } from "./register.ts";
import { searchesFor } from "./searches.ts";
import { findSponsor, nameKey } from "./sponsors.ts";
import type { Check, Company, FoundJob, Job, Reading, Want, Wants } from "./types.ts";
import { closesOn, type Pay } from "./wording.ts";

/** Finds jobs once a day, and works out what Find jobs shows. Rules and ratings are applied when the page is read, so a change to what he wants shows at once. */

const MOST_OPENED = 100;
const SITES_AT_ONCE = 6;
const SAME_SITE_GAP_MS = 1_000;
/** Pages of one site that can fail in a row before the rest are left alone. */
const FAILURES_ALLOWED = 3;
/** Jobs already on the list that are opened again each day, best first, to see whether they have closed. */
const MOST_REOPENED = 20;
/** A posting that couldn't be opened is tried again after this long. */
const RETRY_AFTER_DAYS = 7;
/** How long a job counts as open after it was last seen to be. */
const STILL_OPEN_DAYS = 3;
/** Other places a job is listed that are tried when its first link has closed. */
const MOST_OTHER_LINKS = 2;
/** A job that comes back sooner than this has only moved. */
const RELISTED_AFTER_DAYS = 14;
/** Postings Claude reads in one check. */
const MOST_READ = 30;
/** What Claude's part of the check is called when it goes wrong. */
export const CLAUDE = "Claude’s reading";
/** Jobs he has finished with are kept this long after they were last listed, to notice when one is listed again. */
const FORGET_AFTER_DAYS = 180;
/** LinkedIn can't be asked whether a job is still there, so one seen only there counts as closed after this long. */
const LINKEDIN_LASTS_DAYS = 30;

// Preparing

const wordsOf = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f'’]/g, "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const COMMON = new Set(["the", "and", "of", "in", "at", "for", "a", "uk", "united", "kingdom", "england"]);

/** What careers sites are searched for. Those that can't be searched give everything they have. */
const LISTING_WORDS = ["graduate", "analyst", "junior"];

/** The same job in two cities has the same key, as places are left out of its title. */
type Named = { title: string; company: string; places: string[] };
function keyOf(job: Named): string {
  const places = new Set(job.places.flatMap(wordsOf));
  const title = wordsOf(job.title).filter((w) => !COMMON.has(w));
  const kept = title.filter((w) => !places.has(w) && countryOf(w) === "unknown");
  return `${nameKey(job.company)}|${(kept.length ? kept : title).join(" ")}`;
}
const SIMILAR = 0.6;
function similar(a: string, b: string): boolean {
  const [x, y] = [a, b].map((s) => new Set(wordsOf(s).filter((w) => !COMMON.has(w))));
  const shared = [...x].filter((w) => y.has(w)).length;
  return shared / (x.size + y.size - shared) >= SIMILAR;
}
const sameCompany = (a: string, b: string) => !!a && nameKey(a) === nameKey(b);

type Rated = { job: FoundJob; judged: Judged; listed: OnRegister; profile: number | null } & ReturnType<typeof preferences> & { lower: boolean };

/** Everything jobs are compared with, looked up once as a check can go through thousands. */
function gather(wants: Wants) {
  const companies = db.companies();
  const visaEnds = db.visa()?.ends ?? "";
  const anyOn = companies.some((c) => c.on);
  const graduated = graduationYear(db.entries());
  const list = register();
  const his = new Map<string, Company | undefined>();
  const companyOf = (employer: string) => {
    if (!his.has(employer)) his.set(employer, companies.find((c) => isCompany(c, employer)));
    return his.get(employer);
  };
  const registered = new Map<string, OnRegister>();
  const onRegister = (employer: string): OnRegister => {
    const confirmed = companyOf(employer)?.sponsor;
    if (confirmed && (!list || list.sponsors.some((s) => s.name === confirmed.name))) return "listed";
    if (!list) return null;
    const { match, close } = findSponsor(employer, list.sponsors);
    return match ? "listed" : close.length ? "unsure" : "missing";
  };
  const about = ({ company: employer, sources, openOn }: FoundJob): About => ({ onOwnSite: sources.some((s) => s.name === CAREERS_SITE) && !!openOn && daysBetween(openOn, today()) <= STILL_OPEN_DAYS, visaEnds, graduated, today: today(), rules: companyOf(employer)?.rules ?? [], favourite: anyOn ? !!companyOf(employer)?.on : null });
  return {
    /** One of his companies has one name however a source writes it, so a job from two sources is still one job. */
    keyOf: (job: Named) => keyOf({ ...job, company: companyOf(job.company)?.name ?? job.company }),
    rate(job: FoundJob): Rated | null {
      const judged = judge(job, wants, about(job));
      if ("dropped" in judged) return null;
      if (!registered.has(job.company)) registered.set(job.company, onRegister(job.company));
      const listed = registered.get(job.company)!;
      const { reading } = job;
      return { job, judged, listed, profile: reading ? profile(reading.wants) : null, ...preferences(judged, listed, wants.minPay), lower: judged.lower || !!reading?.experience };
    },
  };
}

// Checking

export type Sources = {
  /** The jobs companies list on their own careers sites, and why any couldn't be read. */
  listings: (companies: Company[], busy: Set<string>, onProgress: (done: number, total: number) => void) => ReturnType<typeof readListings>;
  search: (wants: Wants, onProgress: (done: number, total: number) => void) => Promise<{ jobs: Listed[]; error: string }>;
  /** `skip` holds the LinkedIn jobs already found, and `hours` is how far back to look. */
  linkedIn: (wants: Wants, skip: string[], hours: number, onProgress: (done: number, total: number) => void) => Promise<{ jobs: Listed[]; error: string }>;
  /** Which of these references have been taken down. */
  gone: (refs: string[]) => Promise<Set<string>>;
  register: () => Promise<void>;
  read: (url: string) => Promise<string>;
  wait: () => Promise<void>;
  /** Claude compares postings with his profile. */
  compare: (jobs: ToRead[], onRead: (id: string, reading: Reading) => void) => Promise<{ error: string }>;
};
const pause = () => new Promise<void>((done) => setTimeout(done, SAME_SITE_GAP_MS));
const REAL: Sources = {
  listings: (companies, busy, onProgress) => readListings(companies, LISTING_WORDS, today(), { ask: askPublic, wait: pause }, busy, onProgress),
  search: (wants, onProgress) => (wants.online === false ? Promise.resolve({ jobs: [], error: "" }) : searchOnline(searchesFor(wants, db.companies().filter((c) => c.on).flatMap(namesOf)), { onProgress })),
  linkedIn: (wants, skip, hours, onProgress) => searchLinkedIn(linkedInSearches(wants, coverage(db.companies()).searchOnly), { skip, hours, onProgress }),
  gone: noLongerListed, register: refreshRegister, read: readLink,
  wait: pause,
  compare: (jobs, onRead) => readJobs(jobs, db.entries(), db.facts(), onRead),
};

const running = () => db.lastCheck()?.finishedAt === "";
const readDirectly = () => db.companies().filter((c) => c.on && c.boards?.length);
export const hasLinkedInKey = () => !!process.env.APIFY_TOKEN;
const usesLinkedIn = (w: Wants) => w.linkedIn !== false && hasLinkedInKey();
/** When LinkedIn was last searched without a problem. */
const linkedInAt = () => db.checks().filter((c) => c.sources.some((s) => s.name === LINKEDIN && !s.error)).at(-1)?.startedAt ?? "";
/** Back to the last search, with a little overlap: at least a day, and at most a week. */
const hoursSince = (at: string) => (at ? Math.min(168, Math.max(24, Math.ceil((Date.now() - new Date(at).getTime()) / 3_600_000) + 2)) : 168);
const canCheck = () => { const w = db.wants(); return !!w && (w.online !== false || usesLinkedIn(w) || readDirectly().length > 0); };
export const isDue = () => canCheck() && db.lastCheck()?.startedAt.slice(0, 10) !== today();

/** Starts a check in the background, unless one is running. */
export function startCheck() {
  if (canCheck() && !running()) void runCheck();
}

export async function runCheck(sources = REAL): Promise<void> {
  const wants = db.wants()!;
  const last = db.lastCheck();
  const busy = new Set(last?.startedAt.slice(0, 10) === today() ? last.busy : []);
  const id = db.addCheck({ startedAt: now(), finishedAt: "", step: "search", done: 0, total: 0, seen: 0, companies: 0, sources: [{ name: ONLINE, error: "" }], busy: [...busy] });
  let result: Partial<Check> = {};
  try {
    result = await check(wants, sources, busy, (progress) => db.updateCheck(id, progress));
  } catch (e) {
    console.error(e);
    result = { sources: [{ name: ONLINE, error: "Something went wrong during the check. Try again." }] };
  }
  db.updateCheck(id, { ...result, busy: [...busy], finishedAt: now() });
}

async function check(wants: Wants, sources: Sources, busy: Set<string>, progress: (p: Partial<Check>) => void): Promise<Partial<Check>> {
  // An old or missing register is shown as such, so a failed download never stops the check.
  const parts = { online: [0, 0], direct: [0, 0], linkedIn: [0, 0] };
  const sumOf = (i: 0 | 1) => Object.values(parts).reduce((sum, p) => sum + p[i], 0);
  const show = (part: keyof typeof parts) => (done: number, total: number) => {
    parts[part] = [done, total];
    progress({ step: "search", done: sumOf(0), total: sumOf(1) });
  };
  // It costs a little each time, so once a day is enough.
  const lastLinkedIn = linkedInAt();
  const askLinkedIn = usesLinkedIn(wants) && lastLinkedIn.slice(0, 10) !== today();
  const onLinkedIn = askLinkedIn ? db.foundJobs().flatMap((j) => j.sources.filter((s) => s.name === LINKEDIN).map((s) => s.ref)) : [];
  const [{ jobs: online, error }, direct, linkedIn] = await Promise.all([
    sources.search(wants, show("online")),
    sources.listings(readDirectly(), busy, show("direct")),
    askLinkedIn ? sources.linkedIn(wants, onLinkedIn, hoursSince(lastLinkedIn), show("linkedIn")) : null,
    db.visa()?.ends ? sources.register().catch((e) => console.error(e)) : null,
  ]);

  const jobs = [...direct.jobs, ...online, ...(linkedIn?.jobs ?? [])];
  const { keyOf, rate } = gather(wants);
  const known = new Map(db.foundJobs().map((j) => [keyOf(j), j]));
  const applied = db.jobs();
  const appliedUrls = new Set(applied.map((a) => a.url));
  const appliedKeys = new Set(applied.filter((a) => a.company).map((a) => keyOf({ ...a, places: [a.location] })));
  const kept: Rated[] = [];
  const groups = Map.groupBy(jobs, keyOf);
  let sorted = 0;
  for (const [key, group] of groups) {
    // The app has to answer him while it sorts through thousands.
    if (++sorted % 200 === 0) await new Promise(setImmediate);
    const old = known.get(key);
    if (old) db.updateFound(old.id, { lastSeen: today(), ...listedAgain(old, group, wants), ...(isListedNow(group) && { openOn: today() }), ...(!old.posting && givenPosting(group)) });
    else if (!appliedKeys.has(key) && !group.some((j) => appliedUrls.has(j.url))) {
      const rated = rate(asFound(group, wants));
      if (rated) kept.push(rated);
    }
  }

  const missing = [...known.values()].filter((j) => j.status === "open" && !groups.has(keyOf(j)));
  // With the online search switched off, nothing at all is sent to it.
  const gone = missing.length && wants.online !== false ? await sources.gone(missing.flatMap((j) => j.sources.filter((s) => s.name === ONLINE).map((s) => s.ref)).filter(Boolean)).catch((e) => (console.error(e), new Set<string>())) : new Set<string>();
  for (const j of missing) {
    const others = j.sources.filter((s) => s.name !== LINKEDIN);
    if (others.length ? others.every((s) => gone.has(s.ref)) : daysBetween(j.lastSeen, today()) > LINKEDIN_LASTS_DAYS) db.updateFound(j.id, { status: "closed" });
  }

  // LinkedIn's own pages are never opened by the check. What Apify sent is all it uses.
  const canOpen = (list: Rated[]) => list.filter((r) => !isOnLinkedIn(r.job) && !r.judged.hidden && !busy.has(siteOf(r.job.url))).sort(byBest);
  const stored = db.foundJobs().filter((j) => j.status === "open").map(rate).filter((r) => r !== null);
  const again = canOpen(stored.filter(({ job }) => job.posting && job.triedOn !== today() && job.openOn !== today())).slice(0, MOST_REOPENED);
  const unread = stored.filter(({ job }) => !job.posting && (!job.unopened || !job.triedOn || daysBetween(job.triedOn, today()) >= RETRY_AFTER_DAYS));
  const toOpen = [...again, ...canOpen([...kept.filter((r) => !r.job.posting), ...unread]).slice(0, MOST_OPENED - again.length)].map((r) => r.job);
  const opened = await openPostings(toOpen, sources, { busy, onProgress: (done) => progress({ step: "open", done, total: toOpen.length }) });

  for (const { job } of kept) db.addFound({ ...job, ...opened.get(job.id) });
  for (const { job } of [...again, ...unread]) {
    const now = opened.get(job.id);
    // A posting that was read before is kept when it can't be read today.
    if (now) db.updateFound(job.id, job.posting && now.unopened ? { triedOn: now.triedOn } : { ...now, ...(now.posting && isRewritten(job.posting, now.posting) && { reading: undefined }) });
  }

  const toRead = nextToRead(db.foundJobs().map(rate).filter((r) => r !== null), applied);
  let read = 0;
  if (toRead.length) progress({ step: "read", done: 0, total: toRead.length });
  const { error: claudeError } = toRead.length ? await sources.compare(toRead, (id, reading) => {
    db.updateFound(id, { reading });
    progress({ step: "read", done: ++read, total: toRead.length });
  }) : { error: "" };
  tidy();
  return { seen: jobs.length, companies: new Set(jobs.map((j) => nameKey(j.company))).size, sources: [{ name: ONLINE, error }, { name: CLAUDE, error: claudeError }, ...(linkedIn ? [{ name: LINKEDIN, error: linkedIn.error }] : []), ...[...direct.failed].map(([name, why]) => ({ name, error: why }))] };
}

/** Whether a posting now says something else. Small changes, such as how long ago it was posted, don't count. */
const SAME_WORDS = 0.9;
function isRewritten(before: string, after: string): boolean {
  const [x, y] = [before, after].map((s) => new Set(wordsOf(s)));
  const shared = [...x].filter((w) => y.has(w)).length;
  return shared < SAME_WORDS * Math.max(x.size, y.size);
}

const SKILL_BOOST = 2;
const MOST_SKILLS = 5;
const CLOSING_BOOST = 5;
const CLOSES_SOON_DAYS = 14;
/** The jobs Claude should read next: the ones he'd like most, helped by naming his skills or closing soon. */
function nextToRead(rated: Rated[], applied: Job[]): FoundJob[] {
  const skillEntries = new Set(db.entries().filter((e) => e.kind === "skills").map((e) => e.id));
  const skills = db.facts().filter((f) => f.confirmed && skillEntries.has(f.entryId)).flatMap((f) => f.text.toLowerCase().replace(/^[^:]*:/, "").split(/[,()]/)).map((s) => s.trim()).filter((s) => s.length > 1);
  const order = ({ job, score }: Rated) => {
    const text = ` ${job.posting.toLowerCase().replace(/[^a-z0-9#+.]+|\.(?=\s|$)/g, " ")} `;
    const named = skills.filter((s) => text.includes(` ${s} `)).length;
    return (score ?? 0) + SKILL_BOOST * Math.min(named, MOST_SKILLS) + (job.closes && daysBetween(today(), job.closes) <= CLOSES_SOON_DAYS ? CLOSING_BOOST : 0);
  };
  return rated.filter(({ job, judged, lower }) => job.status === "open" && job.posting && !job.reading && !job.asked && !lower && (!judged.hidden || job.shown) && !isPast(job) && !hasTwin(job, applied))
    .map((r) => ({ job: r.job, order: order(r) })).sort((a, b) => b.order - a.order).slice(0, MOST_READ).map((r) => r.job);
}

/** Has Claude read one job because he asked, opening its posting first if that's still to do. */
export async function readFound(id: string, sources: Pick<Sources, "read" | "wait" | "compare"> = REAL): Promise<void> {
  const job = db.foundJobs().find((j) => j.id === id);
  if (!job || job.status !== "open" || job.asked) return;
  db.updateFound(id, { asked: true, askError: "" });
  let askError = "";
  try {
    let { posting } = job;
    if (!posting) {
      const last = db.lastCheck();
      const busy = new Set(last?.startedAt.slice(0, 10) === today() ? last.busy : []);
      const opened = (await openPostings([job], sources, { busy })).get(id);
      if (opened?.status === "closed") throw new LinkError("The posting has been taken down, so the job has probably closed.", "gone");
      if (!opened?.posting) throw new LinkError("The posting couldn’t be opened. You can add the job and paste its text there instead.", "unreadable");
      db.updateFound(id, opened);
      posting = opened.posting;
    }
    let done = false;
    const { error } = await sources.compare([{ ...job, posting }], (_, reading) => {
      done = true;
      db.updateFound(id, { reading });
    });
    askError = error || (done ? "" : "Claude missed this one. Try again.");
  } catch (e) {
    if (!(e instanceof LinkError)) console.error(e);
    askError = e instanceof LinkError ? e.message : "Something went wrong. Try again.";
  }
  if (db.foundJobs().some((j) => j.id === id)) db.updateFound(id, { asked: false, askError });
}

/** A company's own careers site only lists jobs that are open, and LinkedIn is only searched for new ones. */
const isListedNow = (group: Listed[]) => group.some((j) => j.from === CAREERS_SITE || j.from === LINKEDIN);
const isOnLinkedIn = (job: Pick<FoundJob, "url">) => siteOf(job.url) === "linkedin.com";
/** The posting, when a source gave all of it. */
function givenPosting(group: Listed[]): Partial<FoundJob> {
  const posting = group.find((j) => j.posting)?.posting;
  return posting ? { posting, unopened: "", closes: closesOn(posting, today()), triedOn: today(), openOn: today() } : {};
}

/** What changes when a known job turns up under a new listing. */
function listedAgain(old: FoundJob, group: Listed[], wants: Wants): Partial<FoundJob> {
  const fresh = group.filter((j) => !old.sources.some((s) => s.ref === j.ref));
  // Another source finding the same job isn't the employer listing it again.
  const alsoAt = old.status === "open" && !fresh.some((j) => old.sources.some((s) => s.name === j.from));
  // A company's own page is a better link than LinkedIn's.
  const better = isOnLinkedIn(old) && fresh.find((j) => j.from !== LINKEDIN)?.url;
  if (fresh.length < group.length || alsoAt) return fresh.length ? { sources: [...old.sources, ...fresh.map(asSource)], ...(better && { url: better }) } : {};
  const { url, sources, places } = asFound(group, wants);
  const moved = { url, sources, places, triedOn: "" };
  if (old.status !== "closed") return moved;
  return { ...moved, status: "open", posting: "", unopened: "", ...(daysBetween(old.firstSeen, today()) >= RELISTED_AFTER_DAYS && fresh.some((j) => old.sources.some((s) => s.name === j.from)) ? { relisted: today() } : {}) };
}

const asSource = (j: Listed) => ({ name: j.from, url: j.url, ref: j.ref });

/** One job out of every listing of it, linked to the place he would like best, and to the company's own site if it can be. */
function asFound(group: Listed[], wants: Wants): FoundJob {
  const grade = (j: Listed) => placeOf(j.places, wants.places)?.grade ?? 0;
  const [best] = [...group].sort((a, b) => grade(b) - grade(a) || Number(b.from === CAREERS_SITE) - Number(a.from === CAREERS_SITE) || Number(a.from === LINKEDIN) - Number(b.from === LINKEDIN) || b.posted.localeCompare(a.posted));
  return {
    id: best.ref || best.url, title: best.title, company: best.company, places: [...new Set([...best.places, ...group.flatMap((j) => j.places)])], url: best.url,
    sources: group.map(asSource), type: best.type, pay: best.pay, posted: best.posted, closes: "",
    posting: "", unopened: "", status: "open", shown: false, jobId: "", firstSeen: today(), lastSeen: today(), ...(isListedNow(group) && { openOn: today() }), ...givenPosting(group),
  };
}

type Opened = Partial<Pick<FoundJob, "posting" | "unopened" | "status" | "closes" | "url" | "triedOn" | "openOn">>;

/** Whether the page is about this job, and not a careers home page it was sent on to. */
function isAbout(posting: string, title: string): boolean {
  const there = new Set(wordsOf(posting));
  const wanted = wordsOf(title).filter((w) => !COMMON.has(w) && !/^\d+$/.test(w));
  return wanted.filter((w) => there.has(w)).length * 2 >= wanted.length;
}

/** Opens postings, a few sites at once but one page at a time from each. A job left out of the answer should be tried again another day.
 * Sites in `busy` are skipped, and ones that say they've had too many requests are added to it. */
export async function openPostings(jobs: (Pick<FoundJob, "id" | "title" | "url"> & Partial<Pick<FoundJob, "sources">>)[], { read, wait }: Pick<Sources, "read" | "wait">, { busy = new Set<string>(), onProgress = (() => {}) as (done: number) => void } = {}) {
  const opened = new Map<string, Opened>();
  const sites = [...Map.groupBy(jobs, (j) => siteOf(j.url))];
  let done = 0;
  const readSite = async ([site, list]: (typeof sites)[number]) => {
    let failures = 0;
    let stop: "" | "busy" | "refused" = busy.has(site) ? "busy" : "";
    let first = true;
    const unopened = (job: (typeof jobs)[number], why: string) => opened.set(job.id, { unopened: why, triedOn: today() });
    for (const job of list) {
      if (stop === "refused") unopened(job, stop);
      // A job in several cities can close in one and stay open in another.
      const links = [...new Set([job.url, ...(job.sources ?? []).map((s) => s.url).filter((url) => siteOf(url) === site)])].slice(0, 1 + MOST_OTHER_LINKS);
      for (const url of stop ? [] : links) {
        if (!first) await wait();
        first = false;
        try {
          const posting = await read(url);
          failures = 0;
          if (isAbout(posting, job.title)) opened.set(job.id, { posting, unopened: "", closes: closesOn(posting, today()), url, triedOn: today(), openOn: today() });
          else unopened(job, "unreadable");
        } catch (e) {
          const problem = e instanceof LinkError ? e.problem : "unreadable";
          if (!(e instanceof LinkError)) console.error(e);
          if (problem === "gone") {
            opened.set(job.id, { status: "closed", triedOn: today() });
            continue;
          }
          opened.delete(job.id);
          if (problem === "unreadable" || problem === "refused") unopened(job, problem);
          if (problem === "busy") busy.add(site);
          if (problem === "busy" || problem === "refused") stop = problem;
          else if (++failures === FAILURES_ALLOWED) stop = problem === "unreadable" ? "refused" : "busy";
        }
        break;
      }
      onProgress(++done);
    }
  };
  await Promise.all(Array.from({ length: SITES_AT_ONCE }, async () => {
    for (let site = sites.shift(); site; site = sites.shift()) await readSite(site);
  }));
  return opened;
}

function tidy() {
  for (const j of db.foundJobs()) {
    if (j.status !== "closed" && j.status !== "dismissed") continue;
    if (daysBetween(j.lastSeen, today()) > FORGET_AFTER_DAYS) db.deleteFound(j.id);
    else if (j.posting && j.lastSeen !== today()) db.updateFound(j.id, { posting: "" });
  }
}

// Showing

export type Card = {
  id: string; title: string; company: string; favourite: boolean; url: string; when: string; place: string; kind: string; pay: string;
  /** YYYY-MM-DD or empty. */
  closes: string;
  sponsor: string; note: string; warnings: Warning[]; missing: string[]; rating: Rating;
  /** What Claude made of it, or null until it has been read. `old` is when his profile has changed since. */
  read: { say: string; wants: Want[]; old: boolean } | null;
  /** Claude is reading it because he asked, or why that didn't work. */
  asked: boolean; askError: string;
};
export type Rating = { profile: number | null; preferences: number | null; label: string | null };
export type HiddenJob = { id: string; title: string; company: string; place: string; url: string; say: string; quote: string };

const MOST_SHOWN = 10;
const WORTH_A_LOOK = 60;
/** Jobs at his companies that nobody could confirm are open. A few are worth checking himself, but not a whole list of them. */
const MOST_UNCONFIRMED = 4;
/** Places kept for those when Claude has rated enough jobs to fill the list. */
const KEPT_UNCONFIRMED = 2;

const pounds = (n: number) => `£${n.toLocaleString("en-GB")}`;
const payText = (pay: Pay | null) => (!pay ? "Not stated" : pay.low === null || pay.high === null ? pay.said : pay.low === pay.high ? pounds(pay.low) : `${pounds(pay.low)} to ${pounds(pay.high)}`);

function sponsorText({ judged: { sponsorship: s, abroad }, listed, job }: Rated): string {
  if (abroad === "settled") return "You don’t need a visa there.";
  if (abroad) return "It’s abroad, so it can’t lead to staying in the UK.";
  if (!s.matters) return db.visa()?.ends ? "It should end before your visa does, so sponsorship doesn’t matter." : "";
  if (s.says === "offers") return "They offer sponsorship.";
  const place = listed === "listed" ? "On the sponsor register" : listed === "unsure" ? "Maybe on the sponsor register under another name" : listed === "missing" ? "Not found on the sponsor register" : "The sponsor register hasn’t been downloaded";
  if (s.says === "refuses" || !job.posting) return `${place}.`;
  return `${place}; the posting ${s.says === "unclear" ? "mentions sponsorship but isn’t clear" : "doesn’t mention sponsorship"}.`;
}

const isStillOpen = (j: FoundJob) => !!j.openOn && daysBetween(j.openOn, today()) <= STILL_OPEN_DAYS;

/** Facts about closing jobs and listing them again, as no public record of false job adverts exists. */
function relistings(job: FoundJob, all: FoundJob[]): Warning[] {
  const others = all.filter((j) => j.relisted && j.id !== job.id && sameCompany(j.company, job.company)).length;
  return [
    job.relisted && `This job closed and was listed again on ${shortDay(job.relisted)}, which can mean they aren’t really hiring.`,
    others > 1 && `This company has closed ${others} other jobs and then listed them again.`,
  ].filter((say) => !!say).map((say) => ({ say: String(say) }));
}

const isPast = (j: FoundJob) => !!j.closes && j.closes < today();
/** Both ratings count once there are two. */
const ranked = (r: Rated) => ({ ...r, score: r.profile === null || r.score === null ? r.score : (r.profile + r.score) / 2 });

const hasTwin = (job: FoundJob, applied: Job[]) => applied.some((a) => sameCompany(a.company, job.company) && similar(a.title, job.title));

function card(r: Rated, applied: Job[], all: FoundJob[], version: string): Card {
  const { job, judged } = r;
  const { reading } = job;
  const note = [
    !job.posting && [job.unopened ? "Couldn’t open the posting" : "The posting hasn’t been opened yet", isStillOpen(job) ? "" : job.unopened ? ", so check it’s still open" : ", so it may have closed", "."].join(""),
    hasTwin(job, applied) && "You may already have this one in Applications.",
  ].filter(Boolean).join(" ");
  const warnings = [...(judged.hidden ? [{ say: `${judged.hidden.say}.`, quote: judged.hidden.quote }] : []), ...(reading?.experience ? [{ say: "They want more experience than you have.", quote: reading.experience }] : []), ...judged.warnings, ...relistings(job, all)];
  return {
    id: job.id, title: job.title, company: job.company, favourite: !!judged.favourite, url: job.url, when: job.firstSeen === today() ? "new today" : `found ${shortDay(job.firstSeen)}${job.openOn === today() ? ", still open today" : ""}`,
    place: judged.place.name || "Not stated", kind: judged.kind?.label ?? "Not stated", pay: payText(judged.pay), closes: job.closes,
    sponsor: sponsorText(r), note, warnings, missing: r.missing, rating: { profile: r.profile, preferences: r.score, label: label(r.profile, r.score, !!reading?.experience) },
    read: reading ? { say: reading.say, wants: reading.wants, old: reading.profile !== version } : null, asked: !!job.asked, askError: job.askError ?? "",
  };
}

/** Everything Find jobs shows, or null before he has said what he is looking for. */
export function findings() {
  const wants = db.wants();
  if (!wants) return null;
  const applied = db.jobs();
  const all = db.foundJobs();
  const check = db.lastCheck();
  const { rate } = gather(wants);
  const rated = all.filter((j) => j.status === "open" && !isPast(j)).map(rate).filter((r) => r !== null)
    .sort((a, b) => byBest(ranked(a), ranked(b)) || Number(!a.job.posting) - Number(!b.job.posting));
  const hidden = rated.filter((r) => r.judged.hidden && !r.job.shown);
  const seen = rated.filter((r) => !r.judged.hidden || r.job.shown);
  // Jobs known to be open come first, so he isn't sent to ones that have closed.
  const good = seen.filter((r) => !r.lower && (r.score ?? 0) >= WORTH_A_LOOK && !hasTwin(r.job, applied));
  const read = good.filter((r) => r.profile !== null && r.profile >= WORTH_A_LOOK);
  const unread = good.filter((r) => r.profile === null);
  const unconfirmed = unread.filter((r) => !isStillOpen(r.job));
  const checkHimself = unconfirmed.filter((r) => r.judged.favourite).slice(0, MOST_UNCONFIRMED);
  const shownRead = [...read.filter((r) => isStillOpen(r.job)), ...read.filter((r) => !isStillOpen(r.job))].slice(0, MOST_SHOWN - Math.min(checkHimself.length, KEPT_UNCONFIRMED));
  const fill = new Set([...checkHimself, ...unread.filter((r) => isStillOpen(r.job)), ...unconfirmed.filter((r) => !r.judged.favourite)].slice(0, MOST_SHOWN - shownRead.length));
  // Those with both ratings come first, then the ones Claude hasn't read.
  const worth = [...shownRead, ...unread.filter((r) => fill.has(r))];
  const top = new Set(worth);
  const version = profileVersion(db.facts());
  const errorOf = (name: string) => check?.sources.find((s) => s.name === name)?.error ?? "";
  return {
    wants, check, running: check?.finishedAt === "", asked: seen.some((r) => r.job.asked),
    worth: worth.map((r) => card(r, applied, all, version)),
    rest: seen.filter((r) => !top.has(r)).map((r) => card(r, applied, all, version)),
    hidden: hidden.map(({ job, judged }): HiddenJob => ({ id: job.id, title: job.title, company: job.company, place: judged.place.name, url: job.url, say: judged.hidden!.say, quote: judged.hidden!.quote })),
    canCheck: canCheck(), errors: [wants.online !== false && errorOf(ONLINE), usesLinkedIn(wants) && errorOf(LINKEDIN), errorOf(CLAUDE)].filter((e) => !!e).map(String),
    problems: check?.sources.filter((s) => s.error && (s.name !== ONLINE || wants.online !== false) && (s.name !== LINKEDIN || usesLinkedIn(wants))) ?? [],
  };
}

/** The two ratings for one of his applications, from the full fit check. Null for a job checked before ratings existed. */
export function ratingOf(job: Job): Rating | null {
  const score = job.fit && profile(job.fit.wants);
  if (score === null) return null;
  const wants = db.wants();
  const found = db.foundJobs().find((j) => j.jobId === job.id);
  const as: FoundJob = {
    id: job.id, url: job.url, sources: [], type: "", pay: "", unopened: "", status: "added", shown: true, jobId: job.id, firstSeen: "", lastSeen: "",
    ...found, title: job.title, company: job.company, places: found?.places ?? [job.location], posting: job.posting, closes: job.closes, posted: "",
  };
  const wanted = (wants && gather(wants).rate(as)?.score) ?? null;
  return { profile: score, preferences: wanted, label: label(score, wanted, !!found?.reading?.experience) };
}

// Deciding

/** Makes an application from a found job. `then` starts the fit check. */
export function addToApplications(id: string, then: (jobId: string) => void) {
  const job = db.foundJobs().find((j) => j.id === id);
  if (!job || job.status !== "open") return;
  const jobId = db.addJob(job.posting, job.url);
  const place = placeOf(job.places, db.wants()?.places ?? [])?.name ?? job.places[0] ?? "";
  db.updateJob(jobId, { title: job.title, company: job.company, location: place, closes: job.closes });
  db.updateFound(id, { status: "added", jobId });
  then(jobId);
}

/** Takes the application away again, unless he has already started on it. */
export function undoAdd(id: string) {
  const job = db.foundJobs().find((j) => j.id === id);
  if (job?.status !== "added") return;
  const made = db.job(job.jobId);
  if (made && (made.stage !== "To apply" || db.cv(made.id) || db.letter(made.id))) return;
  if (made) db.deleteJob(made.id);
  db.updateFound(id, { status: "open", jobId: "" });
}
