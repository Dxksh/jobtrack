import assert from "node:assert/strict";
import { test } from "node:test";
import { asLink, findPosting, isPrivate, LinkError, openPublic, readLink, toText } from "../lib/posting.ts";

const BODY = "You will build data pipelines. Requirements: experience with Python and SQL skills. The role has good benefits. ".repeat(9);
const block = (o: object) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`;
const JOB = {
  "@type": "JobPosting", title: "Data Engineer", description: `<p>${BODY}</p><ul><li>Pay &amp; pension</li></ul>`, validThrough: "2027-01-31T00:00",
  hiringOrganization: { name: "Acme" }, jobLocation: { address: { addressLocality: "Leeds", addressCountry: "GB" } },
};

test("a link on its own is a link, and a description is not", () => {
  assert.equal(asLink(" https://jobs.example.com/1?a=b "), "https://jobs.example.com/1?a=b");
  assert.equal(asLink("www.example.com/jobs/1"), "https://www.example.com/jobs/1");
  for (const s of ["Data Engineer", "Apply at https://example.com/1", "Engineer", "javascript:alert(1)", "Node.js"]) assert.equal(asLink(s), null);
});

test("a LinkedIn search link becomes the public page for the job it shows", () => {
  assert.equal(asLink("https://www.linkedin.com/jobs/search/?currentJobId=123&geoId=9"), "https://www.linkedin.com/jobs/view/123");
});

test("the job block meant for search engines is used when there is one", () => {
  for (const o of [JOB, [JOB], { "@graph": [{ "@type": "WebPage" }, JOB] }]) {
    const text = findPosting(`<body>Menu ${block(o)}</body>`)!;
    assert.match(text, /^Job: Data Engineer\nCompany: Acme\nLocation: Leeds, GB\nListed until: 2027-01-31\n\nYou will build/);
    assert.match(text, /- Pay & pension/);
  }
});

test("without that block, the page's own words are used", () => {
  const text = findPosting(`<title>Data Engineer at Acme</title><body><nav>Home</nav><main><p>${BODY}</p></main><script>let x</script></body>`)!;
  assert.match(text, /^Data Engineer at Acme\n\nYou will build/);
  assert.doesNotMatch(text, /Home|let x/);
});

test("login pages, empty pages and lists of jobs are refused", () => {
  assert.equal(findPosting("<body>Sign in to continue</body>"), null);
  assert.equal(findPosting(`<body>${"Please enable cookies to continue. ".repeat(60)}</body>`), null);
  assert.equal(findPosting(`<body>${block([JOB, JOB])}${BODY}</body>`), null);
});

test("codes for special characters are turned back into the characters", () => {
  assert.equal(toText("<p>&pound;40k &#8211; &#x27;hybrid&#x27;</p>"), "£40k – 'hybrid'");
});

test("application forms and other jobs on the page are left out", () => {
  const text = findPosting(`<body><p>${BODY}</p><form>Do you need sponsorship?</form><h2>Similar jobs</h2><p>Chef in York</p></body>`)!;
  assert.doesNotMatch(text, /sponsorship|Similar|Chef/);
  assert.ok(findPosting(`<body><form><p>${BODY}</p></form></body>`), "a page wrapped in one big form still works");
});

test("links to this Mac or its network are never opened", async () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "192.168.1.1", "172.20.0.1", "169.254.169.254", "::1", "::ffff:127.0.0.1", "fd00::1", "fe80::1"])
    assert.equal(isPrivate(ip), true, ip);
  for (const ip of ["8.8.8.8", "172.32.0.1", "2606:4700::1111"]) assert.equal(isPrivate(ip), false, ip);
  for (const url of ["http://127.0.0.1:4317/", "http://localhost/", "http://[::1]/", "http://2130706433/", "http://[::ffff:7f00:1]/"])
    await assert.rejects(openPublic(url), /not a public website/, url);
});

test("a public page can't redirect to this Mac", async () => {
  const visited: string[] = [];
  const read = async (u: URL) => {
    visited.push(u.href);
    return { status: 302, location: "http://127.0.0.1:4317/profile", html: "" };
  };
  await assert.rejects(openPublic("http://8.8.8.8/job", read), /not a public website/);
  assert.deepEqual(visited, ["http://8.8.8.8/job"]);
});

test("a page made to be slow to read is still read quickly", () => {
  const started = performance.now();
  for (const s of ["<!--", "<script>", "<form>", "<main>", "<", "<nav ", "<button><select>"]) findPosting(`<body>${s.repeat(8_000_000 / s.length)}`);
  assert.ok(performance.now() - started < 15_000);
});

test("a closed job that sends you to the company’s job list counts as gone", async () => {
  const page = { status: 200, location: "", html: `<title>Jobs</title><body><p>${BODY}</p></body>` };
  await assert.rejects(readLink("https://jobs.example.com/acme/1", async () => ({ ...page, url: "https://jobs.example.com/acme?error=true" })), (e: LinkError) => e.problem === "gone");
  assert.match(await readLink("https://jobs.example.com/acme/1", async () => ({ ...page, url: "https://jobs.example.com/acme/1" })), /You will build/);
});

test("a page made to be slow to check for a closed job is still checked quickly", async () => {
  const url = "https://jobs.example.com/1";
  const started = performance.now();
  await assert.rejects(readLink(url, async () => ({ status: 200, location: "", url, html: `<body>${"<li>any of:".repeat(20_000)}</body>` })), (e: LinkError) => e.problem === "unreadable");
  assert.ok(performance.now() - started < 2_000);
});
