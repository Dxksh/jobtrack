import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, beforeEach, test } from "node:test";
import { addDays, addMonths, today } from "../lib/dates.ts";
import { CAREERS_SITE } from "../lib/listings.ts";
import { LINKEDIN } from "../lib/linkedin.ts";
import { ONLINE, type Listed } from "../lib/online.ts";
import { LinkError } from "../lib/posting.ts";
import type { Reading, Want } from "../lib/types.ts";

const folder = mkdtempSync(path.join(tmpdir(), "jobtrack-test-"));
process.env.JOBTRACK_DATA = folder;
process.env.JOBTRACK_DEMO = "1";
writeFileSync(path.join(folder, "sponsors.json"), JSON.stringify({ date: today(), sponsors: [{ name: "Ashlar Rail Ltd", town: "Leeds" }, { name: "Tidewell Water Holdings", town: "Hull" }] }));
const db = await import("../lib/db.ts");
const { asLines, coverage, followCompanies, isCompany } = await import("../lib/companies.ts");
const { visaCheck } = await import("../lib/overview.ts");
const { profileVersion } = await import("../lib/reading.ts");
const { addToApplications, CLAUDE, findings, isDue, openPostings, ratingOf, readFound, runCheck, undoAdd } = await import("../lib/find.ts");
after(() => rmSync(folder, { recursive: true, force: true }));

const listed = (title: string, company: string, more: Partial<Listed> = {}): Listed =>
  ({ from: ONLINE, title, company, places: ["Leeds, UK"], url: `https://${company.toLowerCase().replace(/\W/g, "")}.example/${encodeURIComponent(title)}`, ref: `${company}-${title}`, type: "", pay: "", posted: "", ...more });
const words = (title: string, extra = "") => `${title}\nYou will build software in Python and SQL with other developers. ${extra}`;
type Pages = Record<string, string | LinkError>;
/** What a pretend Claude says about a job, by title: how many of four must-haves he has. Jobs left out aren't read. */
type Reads = Record<string, { has: number; experience?: string }>;
let sentToClaude: string[] = [];
const wants = (has: number): Want[] => Array.from({ length: 4 }, (_, i) => ({ need: `Need ${i}`, match: i < has ? "yes" : "no", why: "", weight: "essential" }));
const comparing = (reads: Reads, error = "") => async (jobs: { id: string; title: string }[], onRead: (id: string, r: Reading) => void) => {
  sentToClaude.push(...jobs.map((j) => j.title));
  for (const j of jobs) if (reads[j.title]) onRead(j.id, { say: `About ${j.title}`, wants: wants(reads[j.title].has), experience: reads[j.title].experience ?? "", profile: profileVersion(db.facts()) });
  return { error };
};
/** What LinkedIn was asked since the last test. It's only asked when there is a key. */
const linkedInAsked: { skip: string[]; hours: number }[] = [];
/** Runs a check against a pretend search and pretend pages, and returns the pages it opened. */
/** What the online search has been asked about since the last test. */
const asked: string[] = [];
async function check(jobs: Listed[], pages: Pages = {}, { error = "", gone = [] as string[], direct = [] as Listed[], failed = [] as [string, string][], reads = {} as Reads, claudeError = "", linkedIn = [] as Listed[], linkedInError = "" } = {}) {
  const opened: string[] = [];
  sentToClaude = [];
  await runCheck({
    linkedIn: async (_, skip, hours) => { linkedInAsked.push({ skip, hours }); return { jobs: linkedIn, error: linkedInError }; },
    listings: async () => ({ jobs: direct, failed: new Map(failed) }),
    search: async () => ({ jobs, error }), gone: async (refs) => { asked.push(...refs); return new Set(gone); }, register: async () => {}, wait: async () => {}, compare: comparing(reads, claudeError),
    read: async (url) => {
      opened.push(url);
      const job = [...direct, ...jobs].find((j) => j.url === url);
      const page = pages[job?.title ?? ""] ?? words(job?.title ?? "");
      if (page instanceof LinkError) throw page;
      return page;
    },
  });
  return opened;
}
const titles = (list: { title: string }[]) => list.map((j) => j.title).sort();

beforeEach(() => {
  asked.length = 0;
  linkedInAsked.length = 0;
  delete process.env.APIFY_TOKEN;
  for (const c of db.checks()) db.updateCheck(c.id, { sources: [] });
  for (const j of db.foundJobs()) db.deleteFound(j.id);
  for (const j of db.jobs()) db.deleteJob(j.id);
  followCompanies([]);
  const last = db.lastCheck();
  if (last) db.updateCheck(last.id, { busy: [] });
  db.saveWants({ roles: ["Software engineer", "Data analyst"], places: ["Leeds", "Rest of the UK"], kinds: ["scheme", "permanent"], minPay: 30_000 });
});

test("a check keeps what fits, opens it, and says what it did", async () => {
  await check([listed("Graduate Software Engineer", "Ashlar Rail"), listed("Senior Software Engineer", "Ashlar Rail"), listed("Nurse", "Tidewell Water")]);
  const f = findings()!;
  assert.deepEqual(titles(f.worth), ["Graduate Software Engineer"]);
  assert.equal(f.worth[0].when, "new today");
  assert.match(f.worth[0].sponsor, /^On the sponsor register; the posting doesn’t mention sponsorship/);
  assert.deepEqual([f.check!.seen, f.check!.companies], [3, 2]);
  assert.ok(f.check!.finishedAt && !f.running);
  assert.equal(isDue(), false);
});

test("the same job in several places is one job, with the link for the place he likes best", async () => {
  const near = listed("Graduate Software Engineer, Leeds", "Ashlar Rail");
  await check([listed("Graduate Software Engineer, Hull", "Ashlar Rail Ltd", { places: ["Hull, UK"] }), near, listed("Graduate Data Analyst", "Ashlar Rail")]);
  const f = findings()!;
  assert.equal(f.worth.length, 2);
  const job = f.worth.find((j) => /Software/.test(j.title))!;
  assert.equal(job.url, near.url);
  assert.equal(job.place, "Leeds, UK");
});

test("a title that names every city is still one job", async () => {
  await check([listed("Graduate Software Engineer (Edinburgh/Glasgow)", "Ashlar Rail", { places: ["Glasgow, Scotland, United Kingdom"] }), listed("Graduate Software Engineer (Edinburgh/Glasgow)", "Ashlar Rail", { places: ["Edinburgh, Scotland, United Kingdom"] })]);
  assert.equal(findings()!.worth.length, 1);
});

test("a job is opened once, and a second check doesn’t bring back one he turned down", async () => {
  const jobs = [listed("Graduate Software Engineer", "Ashlar Rail"), listed("Graduate Data Analyst", "Tidewell Water")];
  assert.equal((await check(jobs)).length, 2);
  db.updateFound(findings()!.worth.find((j) => /Data/.test(j.title))!.id, { status: "dismissed" });
  assert.deepEqual(await check([...jobs, listed("Junior Software Engineer", "Harrow and Pike")]), [listed("Junior Software Engineer", "Harrow and Pike").url]);
  assert.deepEqual(titles([...findings()!.worth, ...findings()!.rest]), ["Graduate Software Engineer", "Junior Software Engineer"]);
});

test("a job already in Applications is left out, and a similar one says so", async () => {
  const id = db.addJob("text", "");
  db.updateJob(id, { title: "Graduate Software Engineer", company: "Ashlar Rail Ltd" });
  await check([listed("Graduate Software Engineer", "Ashlar Rail"), listed("Graduate Software Engineer 2027", "Ashlar Rail")]);
  const f = findings()!;
  assert.deepEqual(titles(f.worth), []);
  assert.match(f.rest[0].note, /may already have this one/);
});

test("a hidden job shows its sentence, and comes back when he asks", async () => {
  await check([listed("Graduate Software Engineer", "Ashlar Rail")], { "Graduate Software Engineer": words("Graduate Software Engineer", "You must be a British national.") });
  const f = findings()!;
  assert.equal(f.worth.length, 0);
  assert.deepEqual(f.hidden.map((h) => [h.say, h.quote]), [["Only for British nationals", "You must be a British national."]]);
  db.updateFound(f.hidden[0].id, { shown: true });
  assert.equal(findings()!.hidden.length, 0);
  assert.match(findings()!.worth[0].warnings[0].say, /Only for British nationals/);
});

test("a posting that won’t open stays on the list, and one that has gone doesn’t", async () => {
  await check([listed("Graduate Software Engineer", "Ashlar Rail"), listed("Graduate Data Analyst", "Tidewell Water"), listed("Junior Developer", "Harrow and Pike")], {
    "Graduate Software Engineer": new LinkError("no", "unreadable"), "Graduate Data Analyst": new LinkError("gone", "gone"), "Junior Developer": "Welcome to our careers page. See every vacancy.",
  });
  const all = [...findings()!.worth, ...findings()!.rest];
  assert.deepEqual(titles(all), ["Graduate Software Engineer", "Junior Developer"]);
  assert.ok(all.every((j) => /^Couldn’t open the posting/.test(j.note)));
});

test("a closing date is read, and a job past it is left out", async () => {
  const job = listed("Graduate Software Engineer", "Ashlar Rail");
  await check([job, listed("Graduate Data Analyst", "Tidewell Water")], {
    "Graduate Software Engineer": words(job.title, `\nClosing date: ${addMonths(today(), 1)}`), "Graduate Data Analyst": words("Graduate Data Analyst", `\nClosing date: ${addMonths(today(), -1)}`),
  });
  assert.deepEqual(findings()!.worth.map((j) => [j.title, j.closes]), [[job.title, addMonths(today(), 1)]]);
});

test("a job the search says was taken down is closed", async () => {
  await check([listed("Graduate Software Engineer", "Ashlar Rail")]);
  await check([], {}, { gone: ["Ashlar Rail-Graduate Software Engineer"] });
  assert.equal(findings()!.worth.length, 0);
});

test("when the search fails, the old list stays and the page can say why", async () => {
  await check([listed("Graduate Software Engineer", "Ashlar Rail")]);
  await check([], {}, { error: "The online job search couldn’t be reached." });
  const f = findings()!;
  assert.equal(f.worth.length, 1);
  assert.deepEqual(f.problems, [{ name: "career-ops online search", error: "The online job search couldn’t be reached." }]);
});

test("only ten are shown as worth a look, best first, and old ones go to the rest", async () => {
  await check([...Array.from({ length: 12 }, (_, i) => listed(`Graduate Software Engineer ${"ABCDEFGHIJKL"[i]}`, `Firm ${i}`)), listed("Graduate Data Analyst", "Ashlar Rail", { posted: addMonths(today(), -8) })]);
  const f = findings()!;
  assert.deepEqual([f.worth.length, f.rest.length], [10, 3]);
  assert.equal(f.rest.at(-1)!.title, "Graduate Data Analyst");
});

test("nothing is due without preferences, or with the search switched off", () => {
  db.saveWants({ ...db.wants()!, online: false });
  assert.equal(isDue(), false);
});

test("adding makes an application, and Undo takes it away again", async () => {
  await check([listed("Graduate Software Engineer", "Ashlar Rail")]);
  const id = findings()!.worth[0].id;
  let checked = "";
  addToApplications(id, (jobId) => { checked = jobId; });
  addToApplications(id, () => assert.fail("added twice"));
  const [job] = db.jobs();
  assert.deepEqual([job.title, job.company, job.stage, checked], ["Graduate Software Engineer", "Ashlar Rail", "To apply", job.id]);
  assert.equal(findings()!.worth.length, 0);
  undoAdd(id);
  assert.equal(db.jobs().length, 0);
  assert.equal(findings()!.worth.length, 1);
});

test("one page at a time from each site, and a site that refuses is left alone", async () => {
  let open = 0, most = 0;
  const seen: string[] = [];
  const read = async (url: string) => {
    seen.push(url);
    const slow = url.includes("slow.example");
    if (slow) most = Math.max(most, ++open);
    await new Promise((r) => setTimeout(r, 5));
    if (slow) open--;
    if (url.includes("refuses.example")) throw new LinkError("no", "refused");
    if (url.includes("busy.example")) throw new LinkError("no", "busy");
    return "Engineer";
  };
  const jobs = ["slow", "refuses", "busy"].flatMap((site) => [1, 2, 3].map((n) => ({ id: `${site}${n}`, title: "Engineer", url: `https://${site}.example/${n}` })));
  const r = await openPostings(jobs, { read, wait: async () => {} });
  assert.equal(most, 1);
  assert.equal(seen.filter((u) => u.includes("refuses")).length, 1);
  assert.equal(seen.filter((u) => u.includes("busy")).length, 1);
  assert.equal(r.get("slow3")!.posting, "Engineer");
  assert.ok(r.get("refuses3")!.unopened);
  assert.equal(r.get("busy3"), undefined, "tried again tomorrow");
});

test("companies that share a job site count as one site", async () => {
  const seen: string[] = [];
  const read = async (url: string) => { seen.push(url); throw new LinkError("no", "busy"); };
  const jobs = ["https://one.wd3.jobsite.example/1", "https://two.wd5.jobsite.example/2", "https://jobs.one.co.uk/3", "https://jobs.two.co.uk/4"].map((url) => ({ id: url, title: "Engineer", url }));
  const busy = new Set<string>();
  await openPostings(jobs, { read, wait: async () => {} }, { busy });
  assert.deepEqual(seen.sort(), [jobs[2].url, jobs[3].url, jobs[0].url].sort());
  assert.deepEqual([...busy].sort(), ["jobsite.example", "one.co.uk", "two.co.uk"]);
});

test("a site that says it has had too many requests is left alone for the day", async () => {
  const job = listed("Graduate Software Engineer", "Ashlar Rail");
  await check([job], { [job.title]: new LinkError("no", "busy") });
  assert.match(findings()!.worth[0].note, /hasn’t been opened yet/);
  assert.deepEqual(await check([job]), []);
});

test("of two equal jobs, the one whose posting was read comes first", async () => {
  await check([listed("Graduate Software Engineer", "Ashlar Rail"), listed("Graduate Software Developer", "Ashlar Rail Ltd", { url: "https://other.example/2" })], { "Graduate Software Engineer": new LinkError("no", "unreadable") });
  assert.deepEqual(findings()!.worth.map((j) => j.title), ["Graduate Software Developer", "Graduate Software Engineer"]);
});

test("an application somewhere he can already work isn’t checked against the UK register", () => {
  db.saveWants({ ...db.wants()!, settled: ["Toronto"] });
  db.saveVisa({ name: "Graduate visa", ends: addMonths(today(), 12) });
  const id = db.addJob("A job.", "");
  const visa = { sponsorship: "silent", quote: "", termQuote: "", start: "", end: "", months: 0 } as const;
  db.updateJob(id, { company: "Ashlar Rail", location: "Toronto, Canada", fit: { verdict: "", catch: "", wants: [], templateId: "", visa } });
  assert.equal(visaCheck(db.job(id)!)!.say, "You don’t need a visa there.");
  db.updateJob(id, { location: "Leeds, UK" });
  assert.match(visaCheck(db.job(id)!)!.say, /Ashlar Rail/);
});

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString().slice(0, 10);

test("jobs on the list are opened again another day, and ones that have closed go", async () => {
  const [stays, goes] = [listed("Graduate Software Engineer", "Ashlar Rail"), listed("Graduate Data Analyst", "Tidewell Water")];
  await check([stays, goes]);
  assert.deepEqual(await check([stays, goes]), [], "once a day is enough");
  for (const j of db.foundJobs()) db.updateFound(j.id, { triedOn: ago(1), openOn: ago(1), firstSeen: ago(1) });
  await check([stays, goes], { [goes.title]: new LinkError("gone", "gone") });
  assert.deepEqual(findings()!.worth.map((j) => [j.title, /still open today/.test(j.when)]), [[stays.title, true]]);
});

test("a posting read before is kept when its site can’t be read today", async () => {
  const job = listed("Graduate Software Engineer", "Ashlar Rail");
  await check([job]);
  db.updateFound(db.foundJobs()[0].id, { triedOn: ago(1), openOn: ago(1) });
  await check([job], { [job.title]: new LinkError("no", "unreadable") });
  assert.equal(findings()!.worth[0].note, "");
});

test("a job that closed in one city is still open in another", async () => {
  const [leeds, hull] = [listed("Graduate Software Engineer, Leeds", "Ashlar Rail"), listed("Graduate Software Engineer, Hull", "Ashlar Rail", { places: ["Hull, UK"] })];
  await check([leeds, hull], { [leeds.title]: new LinkError("gone", "gone") });
  assert.deepEqual(findings()!.worth.map((j) => j.url), [hull.url]);
});

test("jobs known to be open are shown before better ones that couldn’t be opened", async () => {
  const jobs = Array.from({ length: 11 }, (_, i) => listed(`Graduate Software Engineer ${"ABCDEFGHIJK"[i]}`, `Firm ${i}`));
  const open = listed("Graduate Data Analyst", "Ashlar Rail", { places: ["Hull, UK"] });
  await check([...jobs, open], Object.fromEntries(jobs.map((j) => [j.title, new LinkError("no", "unreadable")])));
  assert.ok(findings()!.worth.some((j) => j.title === open.title));
});

test("a job that closes and is listed again says so, and uses the new link", async () => {
  await check([listed("Graduate Software Engineer", "Ashlar Rail")]);
  const { id } = db.foundJobs()[0];
  const again = listed("Graduate Software Engineer", "Ashlar Rail", { ref: "new", url: "https://ashlarrail.example/new" });
  db.updateFound(id, { status: "closed", firstSeen: ago(5) });
  await check([again]);
  assert.equal(findings()!.worth[0].warnings.length, 0, "too soon to mean anything");
  db.updateFound(id, { status: "closed", firstSeen: ago(40) });
  await check([{ ...again, ref: "newer" }]);
  assert.equal(findings()!.worth[0].url, again.url);
  assert.match(findings()!.worth[0].warnings[0].say, /closed and was listed again/);
});

test("a company is known by its names, but not by another company’s", () => {
  const acme = { name: "Ashlar Rail", also: ["AshlarRail"] };
  for (const name of ["Ashlar Rail", "Ashlar Rail Group plc", "Ashlar Rail Asset Management", "AshlarRail"]) assert.ok(isCompany(acme, name), name);
  for (const name of ["Ashlar", "Rail Ashlar", ""]) assert.ok(!isCompany(acme, name), name);
  assert.ok(isCompany({ name: "Tidewell" }, "Tidewell Holdings (UK) Ltd"));
  assert.ok(isCompany({ name: "Tidewell" }, "Tidewell Web Services"));
  assert.ok(!isCompany({ name: "Tidewell" }, "Tidewell Water"));
});

test("the company list is saved as typed, and keeps what is known about one taken off", () => {
  followCompanies(["Ashlar Rail, AshlarRail", "Tidewell", "tidewell"]);
  assert.equal(asLines(db.companies()), "Ashlar Rail, AshlarRail\nTidewell");
  const { id } = db.companies().find((c) => c.name === "Tidewell")!;
  db.updateCompany(id, { rules: [{ say: "Ask first.", link: "", checked: "" }] });
  followCompanies(["Ashlar Rail"]);
  assert.equal(asLines(db.companies()), "Ashlar Rail");
  followCompanies(["Ashlar Rail", "Tidewell"]);
  assert.equal(db.companies().find((c) => c.id === id)!.rules.length, 1);
});

test("schemes at companies he picked come first, with what is known about the company", async () => {
  followCompanies(["Tidewell"]);
  db.updateCompany(db.companies().find((c) => c.name === "Tidewell")!.id, { on: true, rules: [{ say: "Ask first.", link: "https://example.com", checked: "" }] });
  await check([listed("Graduate Software Engineer", "Ashlar Rail"), listed("Graduate Data Analyst", "Tidewell Ltd", { places: ["Hull, UK"] })]);
  const [first, second] = findings()!.worth;
  assert.deepEqual([first.company, first.favourite, first.warnings.map((w) => w.say), second.favourite], ["Tidewell Ltd", true, ["Ask first."], false]);
});

test("only a few jobs that couldn’t be confirmed take a place at the top", async () => {
  followCompanies(["Tidewell"]);
  const kinds = ["Payments", "Mapping", "Billing", "Search", "Mobile", "Cloud"].map((w) => listed(`Graduate ${w} Software Engineer`, "Tidewell"));
  const open = Array.from({ length: 10 }, (_, i) => listed(`Graduate Software Engineer ${"ABCDEFGHIJ"[i]}`, `Firm ${i}`));
  await check([...kinds, ...open], Object.fromEntries(kinds.map((j) => [j.title, new LinkError("no", "unreadable")])));
  assert.deepEqual([findings()!.worth.filter((j) => j.favourite).length, findings()!.worth.length], [4, 10]);
});

test("a job on a company's own site and in the search is one job, links to the company, and counts as open", async () => {
  followCompanies(["Ashlar Rail"]);
  const online = listed("Graduate Software Engineer", "Ashlar Rail Holdings", { posted: today() });
  const own = listed("Graduate Software Engineer", "Ashlar Rail", { from: CAREERS_SITE, url: "https://jobs.lever.co/ashlar/1", ref: "https://jobs.lever.co/ashlar/1" });
  await check([online]);
  await check([online], {}, { direct: [own] });
  assert.equal(db.foundJobs().length, 1);
  assert.deepEqual(db.foundJobs()[0].sources.map((s) => s.name), [ONLINE, CAREERS_SITE]);
  assert.equal(db.foundJobs()[0].relisted, undefined);

  db.deleteFound(db.foundJobs()[0].id);
  await check([online], { [own.title]: new LinkError("no", "unreadable") }, { direct: [own] });
  const [job] = findings()!.worth;
  assert.equal(job.url, own.url);
  assert.equal(job.note, "Couldn’t open the posting.");
});

test("companies whose sites failed are named", async () => {
  await check([], {}, { failed: [["Tidewell Water", "The careers site couldn’t be reached."]] });
  assert.deepEqual([findings()!.problems, findings()!.errors], [[{ name: "Tidewell Water", error: "The careers site couldn’t be reached." }], []]);
});

test("a register entry confirmed for a company counts, until it leaves the register", async () => {
  followCompanies(["Tidewell"]);
  const id = db.companies().find((c) => c.name === "Tidewell")!.id;
  await check([listed("Graduate Software Engineer", "Tidewell")]);
  assert.doesNotMatch(findings()!.worth[0].sponsor, /^On the/);
  db.updateCompany(id, { sponsor: { name: "Tidewell Water Holdings", town: "Hull" } });
  assert.match(findings()!.worth[0].sponsor, /^On the sponsor register;/);
  db.updateCompany(id, { sponsor: { name: "Tidewell Gone Ltd", town: "Hull" } });
  assert.doesNotMatch(findings()!.worth[0].sponsor, /^On the/);
});

test("the profile says which companies are read directly and which are only searched for", () => {
  followCompanies(["Ashlar Rail", "Tidewell Water"]);
  db.updateCompany(db.companies().find((c) => c.name === "Ashlar Rail")!.id, { boards: ["https://jobs.lever.co/ashlar"] });
  followCompanies(["Ashlar Rail, Ashlar", "Tidewell Water"]);
  assert.deepEqual(coverage(db.companies()), { direct: 1, searchOnly: ["Tidewell Water"] });
});

test("with the online search switched off, it isn't even asked which jobs have closed", async () => {
  followCompanies(["Ashlar Rail"]);
  db.updateCompany(db.companies().find((c) => c.name === "Ashlar Rail")!.id, { boards: ["https://jobs.lever.co/ashlar"] });
  await check([listed("Graduate Software Engineer", "Tidewell Water")]);
  await check([]);
  assert.equal(asked.length, 1);
  db.saveWants({ ...db.wants()!, online: false });
  assert.ok(findings()!.canCheck);
  await check([]);
  assert.equal(asked.length, 1);
});

test("jobs with both ratings come first by their average, and a poor profile match leaves the top list", async () => {
  await check([listed("Graduate Software Engineer", "Ashlar Rail"), listed("Junior Software Engineer", "Tidewell Water"), listed("Graduate Data Analyst", "Firm A"), listed("Graduate Software Developer", "Firm B")],
    {}, { reads: { "Graduate Software Engineer": { has: 3 }, "Junior Software Engineer": { has: 4 }, "Graduate Data Analyst": { has: 1 } } });
  const { worth, rest } = findings()!;
  assert.deepEqual(worth.map((j) => [j.title, j.rating.profile]), [["Junior Software Engineer", 100], ["Graduate Software Engineer", 75], ["Graduate Software Developer", null]]);
  assert.deepEqual([worth[0].read!.say, worth[0].rating.label, worth[2].read, worth[2].rating.label], ["About Junior Software Engineer", "Strong match", null, null]);
  assert.deepEqual(rest.map((j) => [j.title, j.rating.profile]), [["Graduate Data Analyst", 25]]);
});

test("a job is read once, and again only when its posting is rewritten", async () => {
  const job = listed("Graduate Software Engineer", "Ashlar Rail");
  const reads = { [job.title]: { has: 4 } };
  const reopen = () => db.updateFound(db.foundJobs()[0].id, { triedOn: "2026-01-01", openOn: "2026-01-01" });
  await check([job], {}, { reads });
  assert.deepEqual(sentToClaude, [job.title]);
  reopen();
  const long = words(job.title, "Our team looks after ticket machines, timetables, signals, bridges, depots, freight, staff rotas and lost property across the north.");
  await check([job], {}, { reads });
  assert.deepEqual(sentToClaude, []);
  reopen();
  await check([job], { [job.title]: long }, { reads });
  assert.deepEqual(sentToClaude, [job.title]);
  reopen();
  await check([job], { [job.title]: `${long} Posted yesterday.` }, { reads });
  assert.deepEqual(sentToClaude, []);
});

test("Claude reads at most 30 jobs a check, never hidden ones, and the best first", async () => {
  const many = Array.from({ length: 33 }, (_, i) => listed(`Graduate Software Engineer Team${i}`, `Firm ${i}`));
  const hidden = listed("Graduate Software Engineer Z", "Firm Z");
  const soon = listed("Graduate Software Engineer Soon", "Firm S");
  await check([...many, hidden, soon], { [hidden.title]: words(hidden.title, "Applicants must be British citizens."), [soon.title]: words(soon.title, `Closing date: ${addDays(today(), 5)}`) });
  assert.equal(findings()!.hidden.length, 1);
  assert.equal(sentToClaude.length, 30);
  assert.equal(sentToClaude[0], soon.title);
  assert.ok(!sentToClaude.includes(hidden.title));
});

test("when Claude can't read, the jobs are still there and the reason is given", async () => {
  await check([listed("Graduate Software Engineer", "Ashlar Rail")], {}, { claudeError: "You’ve reached your Claude usage limit." });
  const f = findings()!;
  assert.deepEqual([f.worth.length, f.worth[0].rating.profile, f.errors], [1, null, ["You’ve reached your Claude usage limit."]]);
  assert.deepEqual(f.problems.map((p) => p.name), [CLAUDE]);
});

test("a job that wants far more experience is never in the top list or called more than Maybe", async () => {
  await check([listed("Graduate Software Engineer", "Ashlar Rail")], {}, { reads: { "Graduate Software Engineer": { has: 4, experience: "at least six years" } } });
  const { worth, rest } = findings()!;
  assert.equal(worth.length, 0);
  assert.equal(rest[0].rating.label, "Maybe");
  assert.deepEqual(rest[0].warnings[0], { say: "They want more experience than you have.", quote: "at least six years" });
});

test("he can have one job read, which opens its posting first if need be", async () => {
  const job = listed("Graduate Software Engineer", "Ashlar Rail");
  await check([job], { [job.title]: new LinkError("no", "unreadable") });
  const { id } = db.foundJobs()[0];
  const compare = comparing({ [job.title]: { has: 3 } });
  const wait = async () => {};
  await readFound(id, { read: async () => { throw new LinkError("no", "gone"); }, wait, compare });
  assert.match(findings()!.worth[0].askError, /taken down/);
  const reading = readFound(id, { read: async () => words(job.title), wait, compare });
  assert.ok(findings()!.asked && findings()!.worth[0].asked);
  await reading;
  const [card] = findings()!.worth;
  assert.deepEqual([card.rating.profile, card.asked, card.askError, card.note], [75, false, "", ""]);
  await readFound(id, { read: async () => "", wait, compare: async () => ({ error: "Claude couldn’t finish this." }) });
  assert.deepEqual([findings()!.worth[0].askError, findings()!.worth[0].rating.profile], ["Claude couldn’t finish this.", 75]);
});

test("a reading made before his profile changed says so", async () => {
  await check([listed("Graduate Software Engineer", "Ashlar Rail")], {}, { reads: { "Graduate Software Engineer": { has: 4 } } });
  assert.equal(findings()!.worth[0].read!.old, false);
  const { id } = db.foundJobs()[0];
  db.updateFound(id, { reading: { ...db.foundJobs()[0].reading!, profile: "before" } });
  assert.equal(findings()!.worth[0].read!.old, true);
});

test("an application is rated from its own fit check, whether it was found or pasted in", async () => {
  const fit = (list: Want[]) => ({ verdict: "", catch: "", wants: list, templateId: "" });
  await check([listed("Graduate Software Engineer", "Ashlar Rail")], {}, { reads: { "Graduate Software Engineer": { has: 4 } } });
  const liked = findings()!.worth[0].rating.preferences;
  let id = "";
  addToApplications(db.foundJobs()[0].id, (jobId) => { id = jobId; });
  assert.equal(ratingOf(db.job(id)!), null);
  db.updateJob(id, { fit: fit(wants(2)) });
  assert.deepEqual([ratingOf(db.job(id)!)!.profile, ratingOf(db.job(id)!)!.preferences], [50, liked]);

  const pasted = db.addJob(words("Graduate Software Engineer"));
  db.updateJob(pasted, { title: "Graduate Software Engineer", company: "Ashlar Rail", location: "Leeds, UK", fit: fit(wants(4)) });
  assert.deepEqual([ratingOf(db.job(pasted)!)!.profile, ratingOf(db.job(pasted)!)!.preferences], [100, liked]);
  db.updateJob(pasted, { fit: fit(wants(4).map(({ need, match, why }) => ({ need, match, why }))) });
  assert.equal(ratingOf(db.job(pasted)!), null);
});

test("a well rated job isn't pushed out by ones nobody could open", async () => {
  followCompanies(["Tidewell"]);
  const shut = ["Payments", "Mapping", "Billing", "Search"].map((w) => listed(`Graduate ${w} Software Engineer`, "Tidewell"));
  const rated = Array.from({ length: 9 }, (_, i) => listed(`Graduate Software Engineer ${"ABCDEFGHI"[i]}`, `Firm ${i}`));
  await check([...shut, ...rated.slice(0, 7)], Object.fromEntries(shut.map((j) => [j.title, new LinkError("no", "unreadable")])), { reads: Object.fromEntries(rated.map((j) => [j.title, { has: 4 }])) });
  const split = () => { const { worth } = findings()!; return [worth.filter((j) => j.read).length, worth.filter((j) => !j.read).length]; };
  assert.deepEqual(split(), [7, 3]);
  await check([...shut, ...rated], {}, { reads: Object.fromEntries(rated.map((j) => [j.title, { has: 4 }])) });
  assert.deepEqual(split(), [8, 2]);
});

const onLinkedIn = (title: string, company: string, more: Partial<Listed> = {}) =>
  listed(title, company, { from: LINKEDIN, url: `https://www.linkedin.com/jobs/view/${title.length}0000`, ref: `linkedin-${title.length}0000`, posting: words(title, `Closing date: ${addDays(today(), 9)}`), ...more });

test("LinkedIn is only searched with a key, unless switched off, and once a day", async () => {
  const job = onLinkedIn("Graduate Software Engineer", "Ashlar Rail");
  await check([], {}, { linkedIn: [job] });
  assert.equal(linkedInAsked.length, 0);
  process.env.APIFY_TOKEN = "key";
  db.saveWants({ ...db.wants()!, linkedIn: false });
  await check([], {}, { linkedIn: [job] });
  assert.equal(linkedInAsked.length, 0);
  db.saveWants({ ...db.wants()!, linkedIn: true });
  await check([], {}, { linkedIn: [job], linkedInError: "No luck." });
  assert.deepEqual([findings()!.errors, findings()!.worth.length], [["No luck."], 1]);
  await check([], {}, { linkedIn: [job] });
  await check([], {}, { linkedIn: [job] });
  assert.deepEqual(linkedInAsked, [{ skip: [], hours: 168 }, { skip: [job.ref], hours: 168 }]);
  assert.deepEqual(findings()!.errors, []);
});

test("a LinkedIn job comes with its posting, so its page is never opened", async () => {
  process.env.APIFY_TOKEN = "key";
  const job = onLinkedIn("Graduate Software Engineer", "Ashlar Rail");
  assert.deepEqual(await check([], {}, { linkedIn: [job] }), []);
  assert.deepEqual(sentToClaude, [job.title]);
  const [card] = findings()!.worth;
  assert.deepEqual([card.note, card.closes, card.when], ["", addDays(today(), 9), "new today"]);
  db.updateFound(db.foundJobs()[0].id, { triedOn: "2026-01-01", openOn: "2026-01-01" });
  assert.deepEqual(await check([]), []);
});

test("a job on LinkedIn and elsewhere is one job with the other link, and LinkedIn's text fills in for a page that wouldn't open", async () => {
  process.env.APIFY_TOKEN = "key";
  const here = listed("Graduate Software Engineer", "Ashlar Rail");
  const there = onLinkedIn("Graduate Software Engineer", "Ashlar Rail Ltd");
  await check([here], { [here.title]: new LinkError("no", "unreadable") });
  assert.equal(db.foundJobs()[0].posting, "");
  const nextDay = () => { for (const c of db.checks()) db.updateCheck(c.id, { sources: [] }); };
  nextDay();
  await check([], {}, { linkedIn: [there] });
  assert.equal(db.foundJobs().length, 1);
  assert.equal(db.foundJobs()[0].posting, there.posting);
  assert.deepEqual([findings()!.worth[0].url, findings()!.worth[0].note], [here.url, ""]);

  db.deleteFound(db.foundJobs()[0].id);
  nextDay();
  await check([], {}, { linkedIn: [there] });
  await check([here]);
  assert.equal(findings()!.worth[0].url, here.url);
});

test("a job only seen on LinkedIn counts as closed after a month", async () => {
  process.env.APIFY_TOKEN = "key";
  await check([], {}, { linkedIn: [onLinkedIn("Graduate Software Engineer", "Ashlar Rail")] });
  const { id } = db.foundJobs()[0];
  db.updateFound(id, { lastSeen: addDays(today(), -30) });
  await check([]);
  assert.equal(db.foundJobs()[0].status, "open");
  db.updateFound(id, { lastSeen: addDays(today(), -31) });
  await check([]);
  assert.equal(db.foundJobs()[0].status, "closed");
});
