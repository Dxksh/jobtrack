import assert from "node:assert/strict";
import { test } from "node:test";
import { feedOf, greenhouseLookup, type Reading } from "../lib/boards.ts";
import { LinkError, readLink, type Page } from "../lib/posting.ts";

const LONG = "<p>You will build software with other developers in our Leeds office, and learn from people who have done it for years.</p>".repeat(3);
const read = (link: string, body: unknown, status = 200) => feedOf(link)!.read(status, body);

test("each careers system’s link leads to its own data, and nowhere else", () => {
  for (const [link, url] of [
    ["https://job-boards.greenhouse.io/acme/jobs/123", "https://boards-api.greenhouse.io/v1/boards/acme/jobs/123"],
    ["https://boards.greenhouse.io/embed/job_app?for=acme&token=123", "https://boards-api.greenhouse.io/v1/boards/acme/jobs/123"],
    ["https://apply.workable.com/acme/j/AB12CD/", "https://apply.workable.com/api/v2/accounts/acme/jobs/AB12CD"],
    ["https://jobs.lever.co/acme/1a-2b/apply", "https://api.lever.co/v0/postings/acme/1a-2b"],
    ["https://jobs.eu.lever.co/acme/1a-2b", "https://api.eu.lever.co/v0/postings/acme/1a-2b"],
    ["https://jobs.ashbyhq.com/acme/1a-2b", "https://api.ashbyhq.com/posting-api/job-board/acme"],
    ["https://jobs.smartrecruiters.com/Acme1/744000-graduate-engineer", "https://api.smartrecruiters.com/v1/companies/Acme1/postings/744000"],
    ["https://acme-uk.wd3.myworkdayjobs.com/en-GB/Careers/job/London/Graduate-Engineer_R12", "https://acme-uk.wd3.myworkdayjobs.com/wday/cxs/acme_uk/Careers/job/London/Graduate-Engineer_R12"],
    ["https://abc.fa.em2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_2/job/2669", "https://abc.fa.em2.oraclecloud.com/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id=%222669%22,siteNumber=CX_2"],
  ]) assert.equal(feedOf(link)?.url, url, link);
  for (const link of ["https://example.com/acme/jobs/1", "https://apply.workable.com/j/AB12CD", "http://jobs.lever.co/acme/1", "https://job-boards.greenhouse.io.example.com/acme/jobs/1", "https://job-boards.greenhouse.io/acme", "https://jobs.lever.co/../1",
    "https://acme.wd3.myworkdayjobs.com/Careers/job/London/..%2f..%2fadmin", "https://boards.greenhouse.io/embed/job_app?for=a/b&token=1", "nonsense"]) assert.equal(feedOf(link), null, link);
});

test("a job that has closed is told apart from an answer that settles nothing", () => {
  assert.equal(read("https://job-boards.greenhouse.io/acme/jobs/1", null, 404), "gone");
  assert.equal(read("https://apply.workable.com/acme/j/A1", null, 404), "gone");
  assert.equal(read("https://apply.workable.com/acme/j/A1", { state: "draft" }), null);
  assert.equal(read("https://jobs.lever.co/acme/1", null, 404), null);
  assert.equal(read("https://jobs.ashbyhq.com/acme/1", { jobs: [{ id: "2" }] }), null);
  assert.equal(read("https://jobs.smartrecruiters.com/Acme/1", { id: "1", active: false }), "gone");
  assert.equal(read("https://a.wd3.myworkdayjobs.com/C/job/X_R1", { httpStatus: 403, errorCode: "S22" }, 403), "gone");
  assert.equal(read("https://a.wd3.myworkdayjobs.com/C/job/X_R1", {}, 403), null);
});

test("titles, places and descriptions are read from each system", () => {
  const of = (link: string, body: unknown) => { const r = read(link, body) as Reading; return [r.title, r.places.join("; "), r.html.length]; };
  assert.deepEqual(of("https://job-boards.greenhouse.io/acme/jobs/1", { title: "Engineer", location: { name: "Leeds" }, content: LONG }), ["Engineer", "Leeds", 1]);
  assert.deepEqual(of("https://apply.workable.com/acme/j/A1", { state: "published", title: "Engineer", location: { city: "Leeds", country: "United Kingdom" }, description: LONG, requirements: "<p>SQL</p>" }), ["Engineer", "Leeds, United Kingdom", 2]);
  assert.deepEqual(of("https://jobs.lever.co/acme/1", { text: "Engineer", categories: { location: "Leeds" }, description: LONG, lists: [{ text: "Needs", content: "<li>SQL</li>" }] }), ["Engineer", "Leeds", 2]);
  assert.deepEqual(of("https://jobs.ashbyhq.com/acme/1", { jobs: [{ id: "1", title: "Engineer", location: "Leeds", descriptionHtml: LONG }] }), ["Engineer", "Leeds", 1]);
  assert.deepEqual(of("https://jobs.smartrecruiters.com/Acme/1", { id: "1", active: true, name: "Engineer", location: { city: "Leeds", country: "gb" }, jobAd: { sections: { jobDescription: { text: LONG } } } }), ["Engineer", "Leeds, gb", 1]);
  assert.deepEqual(of("https://a.wd3.myworkdayjobs.com/C/job/X_R1", { jobPostingInfo: { title: "Engineer", location: "Leeds", additionalLocations: ["Hull"], jobDescription: LONG } }), ["Engineer", "Leeds; Hull", 1]);
  assert.deepEqual(of("https://a.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1/job/1", { items: [{ Title: "Engineer", PrimaryLocation: "Leeds", ExternalDescriptionStr: LONG }] }), ["Engineer", "Leeds", 1]);
});

/** Pretends to be the internet, and keeps a note of what was opened. */
function web(pages: Record<string, Partial<Page> & { url?: string }>) {
  const opened: string[] = [];
  return { opened, open: async (url: string) => { opened.push(url); return { status: 404, location: "", html: "", url, ...pages[url] }; } };
}
const problem = (p: string) => (e: LinkError) => e.problem === p;

test("a job is read from the data without opening its page", async () => {
  const api = "https://boards-api.greenhouse.io/v1/boards/acme/jobs/1";
  const w = web({ [api]: { status: 200, html: JSON.stringify({ title: "Graduate Engineer", location: { name: "Leeds" }, application_deadline: "2027-01-31T23:59:00Z", content: LONG.replaceAll("<", "&lt;").replaceAll(">", "&gt;") }) } });
  const posting = await readLink("https://job-boards.greenhouse.io/acme/jobs/1", w.open);
  assert.match(posting, /^Job: Graduate Engineer\nLocation: Leeds\nListed until: 2027-01-31\n\nYou will build software/);
  assert.doesNotMatch(posting, /[<>]/);
  assert.deepEqual(w.opened, [api]);
});

test("the page is used when the data doesn’t settle it, but not when the site refuses", async () => {
  const link = "https://jobs.lever.co/acme/1";
  const page = `<title>Engineer</title><main>${"<p>You will need experience, skills and a degree. The role has responsibilities, benefits and a salary. Apply now to join the team.</p>".repeat(12)}</main>`;
  assert.match(await readLink(link, web({ [link]: { status: 200, html: page } }).open), /^Engineer/);
  const busy = web({ "https://api.lever.co/v0/postings/acme/1": { status: 429 } });
  await assert.rejects(readLink(link, busy.open), problem("busy"));
  assert.equal(busy.opened.length, 1);
  await assert.rejects(readLink("https://a.wd3.myworkdayjobs.com/C/job/X_R1", web({ "https://a.wd3.myworkdayjobs.com/wday/cxs/a/C/job/X_R1": { status: 403, html: "<p>Blocked</p>" } }).open), problem("refused"));
});

test("a short link, and a company’s own page, lead to the data", async () => {
  const body = { status: 200, html: JSON.stringify({ state: "published", title: "Graduate Engineer", description: LONG }) };
  const w = web({ "https://apply.workable.com/j/A1": { status: 200, html: "<p>Workable</p>", url: "https://apply.workable.com/acme/j/A1" }, "https://apply.workable.com/api/v2/accounts/acme/jobs/A1": body });
  assert.match(await readLink("https://apply.workable.com/j/A1", w.open), /Graduate Engineer/);
  const own = "https://acme.example/careers?gh_jid=7";
  assert.equal(greenhouseLookup(own), "https://boards.greenhouse.io/embed/job_app?token=7");
  const g = web({ [own]: { status: 200, html: "<p>Careers</p>" }, [greenhouseLookup(own)!]: { status: 200, html: "", url: "https://boards.greenhouse.io/embed/job_app?for=acme&token=7" }, "https://boards-api.greenhouse.io/v1/boards/acme/jobs/7": { status: 404 } });
  await assert.rejects(readLink(own, g.open), problem("gone"));
});
