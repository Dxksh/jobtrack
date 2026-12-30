import assert from "node:assert/strict";
import { test } from "node:test";
import { LINKEDIN, linkedInSearches, searchLinkedIn, type Ask } from "../lib/linkedin.ts";
import type { Wants } from "../lib/types.ts";

const wants: Wants = { roles: ["Software engineer", "Technology consultant"], places: ["Leeds", "Toronto", "Remote anywhere"], kinds: ["scheme"], minPay: 0 };
const item = (id: number, more = {}) => ({ id: String(4_000_000 + id), title: `Graduate Developer ${id}`, companyName: "Ashlar Rail", location: "Leeds, England, United Kingdom", postedDate: "2026-12-20T00:00:00.000Z", salary: "£30,000.00/yr - £34,000.00/yr", contractType: "Full-time", description: "Build things.", recruiterName: "A Person", ...more });
const search = { keywords: "graduate", location: "United Kingdom" };
/** A pretend Apify. `runs` says how each run ends, and `items` what it found. */
function apify(items: unknown[], { statuses = ["SUCCEEDED"], error }: { statuses?: string[]; error?: { status: number; body: unknown } } = {}) {
  const calls: { path: string; input?: Record<string, unknown> }[] = [];
  const ends = [...statuses];
  const ask: Ask = async (path, input) => {
    calls.push({ path, input: input as Record<string, unknown> });
    if (error) return error;
    if (path.startsWith("datasets/")) return { status: 200, body: items };
    return { status: 201, body: { data: { id: "run1", defaultDatasetId: "set1", status: ends.length > 1 ? ends.shift() : ends[0] } } };
  };
  return { ask, calls };
}

test("it searches for his kind of roles, one place abroad, and the companies that can't be read directly", () => {
  assert.deepEqual(linkedInSearches(wants, ["Tidewell"]), [
    { keywords: "graduate", location: "United Kingdom", companyName: ["Tidewell"] },
    { keywords: "graduate software engineer", location: "Toronto" },
    { keywords: "graduate software engineer", location: "United Kingdom" },
    { keywords: "graduate technology consultant", location: "United Kingdom" },
  ]);
  assert.ok(linkedInSearches({ ...wants, roles: ["Enterprise architecture"] }, []).some((s) => s.keywords === "graduate enterprise architecture" && s.location === "United Kingdom"));
  assert.deepEqual(linkedInSearches({ ...wants, roles: ["Beekeeper"], places: ["Leeds"] }, []), [{ keywords: "graduate Beekeeper", location: "United Kingdom" }]);
});

test("a job is read with its posting, a plain link and yearly pay, and nothing about the recruiter", async () => {
  const { ask } = apify([item(1)]);
  const { jobs, error } = await searchLinkedIn([search], { ask });
  assert.equal(error, "");
  assert.deepEqual(jobs, [{ from: LINKEDIN, title: "Graduate Developer 1", company: "Ashlar Rail", places: ["Leeds, England, United Kingdom"], url: "https://www.linkedin.com/jobs/view/4000001", ref: "linkedin-4000001", type: "Full-time", pay: "£30,000 to £34,000 a year", posted: "2026-12-20", posting: "Graduate Developer 1\n\nBuild things." }]);
});

test("no more than 200 jobs are asked for in all, with a price limit, and known jobs are skipped", async () => {
  const { ask, calls } = apify([]);
  await searchLinkedIn(Array.from({ length: 4 }, () => search), { ask, skip: ["linkedin-4000001"], hours: 26 });
  const starts = calls.filter((c) => c.input);
  assert.equal(starts.length, 4);
  for (const { path, input } of starts) {
    assert.match(path, /maxItems=50&maxTotalChargeUsd=0\.04/);
    assert.deepEqual([input!.limit, input!.skipJobId, input!.urlParam], [50, ["4000001"], [{ key: "f_TPR", value: "r93600" }]]);
  }
});

test("it waits for a slow search, and keeps what one that ran out of time had found", async () => {
  const slow = apify([item(1)], { statuses: ["READY", "RUNNING", "SUCCEEDED"] });
  assert.equal((await searchLinkedIn([search], slow)).jobs.length, 1);
  assert.equal(slow.calls.filter((c) => c.path.startsWith("actor-runs/run1")).length, 2);
  const late = await searchLinkedIn([search], apify([item(1)], { statuses: ["TIMED-OUT"] }));
  assert.deepEqual([late.jobs.length, late.error], [1, "LinkedIn couldn’t be searched through Apify this time."]);
});

test("a refused key or no credit left stops the rest and says so", async () => {
  const all = Array.from({ length: 7 }, () => search);
  const refused = apify([], { error: { status: 401, body: { error: { type: "user-or-token-not-found", message: "" } } } });
  assert.match((await searchLinkedIn(all, refused)).error, /didn’t accept your key/);
  assert.equal(refused.calls.length, 3);
  const spent = apify([], { error: { status: 403, body: { error: { type: "platform-feature-disabled", message: "Monthly usage hard limit exceeded" } } } });
  assert.match((await searchLinkedIn(all, spent)).error, /credit has run out/);
});

test("odd answers are left out, and long ones are cut", async () => {
  const { ask } = apify([null, "x", item(2, { id: "../../me" }), item(3, { title: "" }), item(4, { companyName: 5 }), item(5, { description: "a".repeat(90_000), title: "T".repeat(900), salary: { a: 1 } })]);
  const { jobs } = await searchLinkedIn([search], { ask });
  assert.equal(jobs.length, 1);
  assert.ok(jobs[0].posting!.length < 31_000 && jobs[0].title.length === 300 && jobs[0].pay === "");
});
