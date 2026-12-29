import assert from "node:assert/strict";
import { test } from "node:test";
import { listingOf, readListings, type Ask } from "../lib/listings.ts";

const TODAY = "2026-12-29";
const read = (link: string, body: unknown, at = 0) => {
  const listing = listingOf("Ashlar Rail", link, ["graduate", "analyst"], TODAY)!;
  return listing.read(body, listing.asks[at])!;
};
const brief = (link: string, body: unknown) => read(link, body).jobs.map((j) => [j.title, j.places.join("; "), j.url, j.posted]);

test("each careers system's list becomes plain jobs", () => {
  assert.deepEqual(brief("https://job-boards.greenhouse.io/ashlar", { jobs: [
    { id: 1, title: "Graduate Engineer", location: { name: "Leeds, UK" }, first_published: "2026-12-01T09:00:00Z" },
    { id: 2, title: "Data Analyst", location: { name: "Hybrid" }, metadata: [{ name: "Team", value: "Data" }, { name: "Job Posting Location", value: ["Hull, UK"] }] },
    { id: 3, title: "" },
  ] }), [["Graduate Engineer", "Leeds, UK", "https://job-boards.greenhouse.io/ashlar/jobs/1", "2026-12-01"], ["Data Analyst", "Hull, UK", "https://job-boards.greenhouse.io/ashlar/jobs/2", ""]]);
  assert.deepEqual(brief("https://jobs.lever.co/ashlar", [{ text: "Engineer", categories: { location: "Leeds", allLocations: ["Leeds", "Hull"] }, hostedUrl: "https://jobs.lever.co/ashlar/a", createdAt: Date.UTC(2026, 10, 3) }]),
    [["Engineer", "Leeds; Hull", "https://jobs.lever.co/ashlar/a", "2026-11-03"]]);
  assert.deepEqual(brief("https://jobs.ashbyhq.com/ashlar", { jobs: [{ id: "a", title: "Engineer", location: "Leeds", secondaryLocations: [{ location: "Hull" }], publishedAt: "2026-12-02" }, { id: "b", title: "Secret", isListed: false }] }),
    [["Engineer", "Leeds; Hull", "https://jobs.ashbyhq.com/ashlar/a", "2026-12-02"]]);
  assert.deepEqual(brief("https://apply.workable.com/ashlar", { jobs: [{ title: "Engineer", city: "Leeds", country: "United Kingdom", shortcode: "AB1", published_on: "2026-12-03" }] }),
    [["Engineer", "Leeds, United Kingdom", "https://apply.workable.com/ashlar/j/AB1", "2026-12-03"]]);
  assert.deepEqual(brief("https://careers.ashlar.example/careers?domain=ashlar.example", { data: { count: 1, positions: [{ id: 7, name: "Graduate", locations: ["Leeds, United Kingdom"], postedTs: Date.UTC(2026, 11, 4) / 1000 }] } }),
    [["Graduate", "Leeds, United Kingdom", "https://careers.ashlar.example/careers/job/7", "2026-12-04"]]);
  assert.deepEqual(brief("phenom:https://jobs.ashlar.example/uk/en", { refineSearch: { data: { jobs: [{ jobId: "9", title: "R&amp;D Graduate", city: "Leeds", country: "United Kingdom", postedDate: "2026-12-05T00:00:00" }] } } }),
    [["R&D Graduate", "Leeds, United Kingdom", "https://jobs.ashlar.example/uk/en/job/9", "2026-12-05"]]);
});

test("a long list is read page by page", () => {
  const { jobs, more } = read("https://jobs.smartrecruiters.com/Ashlar", { totalFound: 130, content: [{ id: "5", name: "Engineer", location: { city: "Selby" } }] });
  assert.deepEqual(jobs[0].places, ["Selby, UK"]);
  assert.match(more![0].url, /offset=100$/);
});

test("Workday is asked again for the UK only, using that site's own name for the filter", () => {
  const link = "https://ashlar-rail.wd3.myworkdayjobs.com/en-GB/Careers";
  const listing = listingOf("Ashlar Rail", link, ["graduate", "analyst"], TODAY)!;
  assert.equal(listing.asks[0].url, "https://ashlar-rail.wd3.myworkdayjobs.com/wday/cxs/ashlar_rail/Careers/jobs");
  const posting = { title: "Graduate", externalPath: "/job/Leeds/Graduate_R1", locationsText: "2 Locations", postedOn: "Posted 3 Days Ago" };
  const first = listing.read({ total: 90, jobPostings: [posting], facets: [{ facetParameter: "group", values: [{ facetParameter: "country", values: [{ descriptor: "France", id: "f" }, { descriptor: "United Kingdom", id: "u" }] }] }] }, listing.asks[0])!;
  assert.deepEqual(first.jobs.map((j) => [j.places[0], j.url, j.posted]), [["Leeds", "https://ashlar-rail.wd3.myworkdayjobs.com/Careers/job/Leeds/Graduate_R1", "2026-12-26"]]);
  assert.deepEqual(first.more!.map((a) => { const b = a.body as { searchText: string; appliedFacets: unknown }; return [b.searchText, b.appliedFacets]; }), [["graduate", { country: ["u"] }], ["analyst", { country: ["u"] }]]);
  assert.deepEqual(listing.read({ total: 1, jobPostings: [{ ...posting, locationsText: "Selby" }] }, first.more![0]), { jobs: [{ ...first.jobs[0], places: ["Selby, UK"] }], more: [] });

  const elsewhere = listing.read({ total: 2, jobPostings: [{ ...posting, locationsText: "Tukang" }, { ...posting, locationsText: "Paris, France" }], facets: [{ facetParameter: "Country", values: [{ descriptor: "Singapore", id: "s" }] }] }, listing.asks[0])!;
  assert.deepEqual(elsewhere.jobs.map((j) => j.places[0]), ["Paris, France"], "a town it doesn't know is abroad when the UK isn't among the countries");

  const towns = listing.read({ total: 90, jobPostings: [], facets: [{ facetParameter: "locations", values: [{ descriptor: "Paris", id: "p" }, { descriptor: "Leeds, UK", id: "l" }] }] }, listing.asks[0])!;
  assert.deepEqual((towns.more![0].body as { appliedFacets: unknown }).appliedFacets, { locations: ["l"] });
});

test("a web page of jobs is read from its links, with the place beside each", () => {
  const page = `<a href="/about">About</a><a href="/careers/SearchJobs/?jobOffset=20">2</a><a href="/careers/SearchJobs/?jobOffset=40">3</a>
    <article><h3><a href="/careers/JobDetail/Audit/101"> Audit </a></h3><span>Programme: Full Time Graduate</span><span>Location: Leeds</span><a href="/careers/JobDetail/Audit/101">Apply</a></article>
    <article><h3>Data &amp; AI Graduate</h3><p class="job-location"><b>Hull</b></p><p>Location: <b>Hull</b></p><a href="/careers/JobDetail/Data/102">View role</a></article>
    <tr><td><a href="https://ashlar.example/opp/103-x/en">Graduate, Paris</a></td><td>Paris</td></tr>
    <a aria-label="Learn more about Graduate Engineer" href="/careers/JobDetail/E/104">Learn more</a><span class="location">Selby, UK, </span>`;
  const { jobs, more } = read("page:https://ashlar.example/careers/SearchJobs/", page);
  assert.deepEqual(jobs.map((j) => [j.title, j.places.join(), j.type, j.url]), [
    ["Audit", "Leeds", "Full Time Graduate", "https://ashlar.example/careers/JobDetail/Audit/101"],
    ["Data & AI Graduate", "Hull", "", "https://ashlar.example/careers/JobDetail/Data/102"],
    ["Graduate, Paris", "Paris", "", "https://ashlar.example/opp/103-x/en"],
    ["Graduate Engineer", "Selby, UK", "", "https://ashlar.example/careers/JobDetail/E/104"],
  ]);
  assert.deepEqual(more, [{ url: "https://ashlar.example/careers/SearchJobs/?jobOffset=20" }]);
});

test("a posting marked the German way is left out unless it's in the UK", () => {
  const job = (title: string, location: string) => ({ id: title, title, location });
  assert.deepEqual(brief("https://jobs.ashbyhq.com/ashlar", { jobs: [job("Trainee IT (w/m/d)", "Multiple Locations"), job("Analyst (m/f/d)", "London, UK"), job("Trainee IT", "Multiple Locations")] }).map(([title]) => title), ["Analyst (m/f/d)", "Trainee IT"]);
});

test("a hostile page can't hold up the check", () => {
  const started = Date.now();
  for (const bit of ["<a href=\"/job/x/123\">", "<h3>", "<", "<a <a ", `<a href="${"/job/1".repeat(2_000)}">`, "<aaaa", "<p>, - ", "location:", "<i class=\"location\">", "<!--"]) read("page:https://ashlar.example/jobs", `<a href="/job/x/${bit.length}123">A</a>${bit.repeat(400_000 / bit.length)}`);
  assert.ok(Date.now() - started < 3_000, `${Date.now() - started} ms`);
});

test("whatever a site sends for one job is cut to a sensible length", () => {
  const long = "/job/1".repeat(60_000);
  const started = Date.now();
  const page = `<base href="https://ashlar.example/${long}/"><a href="/job/x/123" aria-label="Learn more about ${"Engineer ".repeat(50_000)}">Learn more</a>${'<a href="1x">B</a>'.repeat(5_000)}`;
  const [job, ...others] = read("page:https://ashlar.example/jobs", page).jobs;
  assert.ok(job.title.length <= 300 && !others.length);
  const { jobs } = read("https://jobs.ashbyhq.com/ashlar", { jobs: [
    { id: "a", title: "x".repeat(1_000_000), location: "y".repeat(1_000_000), employmentType: "z".repeat(1_000_000), secondaryLocations: Array.from({ length: 10_000 }, () => ({ location: "Leeds" })) },
    { id: "b".repeat(1_000_000), title: "Engineer", location: "Leeds" },
  ] });
  assert.equal(jobs.length, 1);
  assert.ok(jobs[0].title.length <= 300 && jobs[0].type.length <= 200 && jobs[0].places.length <= 50 && jobs[0].places.every((p) => p.length <= 200));
  assert.ok(Date.now() - started < 2_000, `${Date.now() - started} ms`);
});

test("the next page has to be on the same site, with an address of a sensible length", () => {
  const link = "page:https://ashlar.example/jobs";
  const nextOf = (href: string) => read(link, `<a href="/job/x/123">Engineer</a><a href="${href}">2</a>`).more;
  assert.deepEqual(nextOf("?startrow=25&amp;q=a"), [{ url: "https://ashlar.example/jobs?startrow=25&q=a" }]);
  assert.deepEqual(nextOf("https://other.example/jobs?startrow=25"), []);
  assert.deepEqual(nextOf(`?startrow=25&q=${"a".repeat(3_000_000)}`), []);
  assert.deepEqual(nextOf(`?startrow=25&q=${"é".repeat(900)}`), [], "it grows past the limit once written out as an address");
  const listing = listingOf("Ashlar Rail", link, ["graduate"], TODAY)!;
  const started = Date.now();
  assert.equal(listing.read('<a href="1x">B</a>'.repeat(50_000), { url: `https://ashlar.example/${"/job/1".repeat(500_000)}` }), null);
  assert.ok(Date.now() - started < 500);
});

test("links that aren't a careers system we know, or aren't safe, are refused", () => {
  for (const link of ["", "https://ashlar.example/jobs", "http://jobs.lever.co/ashlar", "page:javascript:alert(1)", "https://jobs.lever.co/", "https://jobs.lever.co.evil.example/ashlar", "https://jobs.lever.co/..%2f"]) assert.equal(listingOf("Ashlar", link, ["a"], TODAY), null, link);
  assert.deepEqual(read("https://jobs.lever.co/ashlar", [{ text: "Engineer", hostedUrl: "javascript:alert(1)" }]).jobs, []);
});

test("one failing site doesn't stop the others, and a busy one is left alone", async () => {
  const lever = (name: string) => ({ name, boards: [`https://jobs.lever.co/${name.toLowerCase()}`] });
  const asked: string[] = [];
  const busy = new Set<string>();
  const ask = async ({ url }: Ask) => {
    asked.push(url);
    if (url.includes("harrow")) return { status: 429, body: "" };
    if (url.includes("ashby")) throw new Error("no network");
    if (url.includes("greenhouse")) return { status: 403, body: "" };
    if (url.includes("workable")) return { status: 200, body: "<html>" };
    return { status: 200, body: [{ text: "Engineer", categories: { location: "Leeds" }, hostedUrl: "https://jobs.lever.co/ashlar/a" }] };
  };
  const progress: string[] = [];
  const { jobs, failed } = await readListings([lever("Ashlar"), lever("Harrow"), lever("Pike"), { name: "Selby", boards: ["https://jobs.ashbyhq.com/selby"] }, { name: "Hull", boards: ["https://job-boards.greenhouse.io/hull"] }, { name: "Goole", boards: ["https://apply.workable.com/goole"] }, { name: "Odd", boards: ["https://odd.example"] }, { name: "None" }],
    ["graduate"], TODAY, { ask, wait: async () => {} }, busy, (done, total) => progress.push(`${done}/${total}`));
  assert.deepEqual(jobs.map((j) => j.company), ["Ashlar"]);
  assert.deepEqual(Object.fromEntries(failed), {
    Harrow: "The careers site has had too many requests today.", Pike: "The careers site has had too many requests today.", Selby: "The careers site couldn’t be reached.",
    Hull: "The careers site won’t let Jobtrack read it.", Goole: "The careers site didn’t answer properly.", Odd: "The careers link isn’t one Jobtrack can read.",
  });
  assert.deepEqual([...busy], ["lever.co"]);
  assert.ok(!asked.some((u) => u.includes("pike")));
  assert.equal(progress.at(-1), "6/6");
});
