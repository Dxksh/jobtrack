import assert from "node:assert/strict";
import { test } from "node:test";
import { ONLINE, MOST_REQUESTS, noLongerListed, searchOnline, type Search } from "../lib/online.ts";
import { searchesFor } from "../lib/searches.ts";
import type { Wants } from "../lib/types.ts";

const WANTS: Wants = { roles: ["Software engineer", "Data analyst"], places: ["Leeds", "Rest of the UK"], kinds: ["scheme", "permanent"], minPay: 30_000 };
const card = (n: number, more = {}) => ({ id: `jc_${n}`, title: `Graduate Engineer ${n}`, employer: { name: "Ashlar Rail" }, locations: ["Leeds"], url: `https://example.com/${n}`, candidate_match: "in", ...more });
const answer = (results: unknown[], more = {}) => ({ status: 200, body: { result: { structuredContent: { results, total: results.length, ...more } } } });

/** A pretend service that records what it was sent. */
function service(reply: (args: Record<string, unknown>, n: number) => { status: number; body: unknown }) {
  const sent: Record<string, unknown>[] = [];
  const send = async (body: { params: { arguments: Record<string, unknown> } }) => { sent.push(body.params.arguments); return reply(body.params.arguments, sent.length); };
  return { sent, options: { send, wait: async () => {} } };
}
const UK: Search[] = [{ query: "graduate scheme", candidate_country: "GB" }, { query: "junior data", candidate_country: "GB" }];

test("searches come from what he typed, and hold nothing else about him", () => {
  const list = searchesFor(WANTS);
  assert.ok(list.some((s) => s.query === "graduate scheme"));
  assert.ok(list.some((s) => /software/.test(s.query)) && list.some((s) => /data/.test(s.query)));
  assert.ok(!list.some((s) => /consult|product/.test(s.query)));
  assert.ok(list.every((s) => s.candidate_country === "GB"));
  assert.ok(list.length <= MOST_REQUESTS);
  assert.equal(new Set(list.map((s) => JSON.stringify(s))).size, list.length);
  assert.ok(searchesFor({ ...WANTS, kinds: ["internship"] }).some((s) => /off cycle/.test(s.query)));
  assert.ok(!list.some((s) => /off cycle/.test(s.query)));
});

test("a city abroad is searched for by name, without a country", () => {
  const list = searchesFor({ ...WANTS, places: ["Toronto"] });
  assert.ok(list.length && list.every((s) => /Toronto/.test(s.query) && !s.candidate_country));
  const many = searchesFor({ roles: ["Consultant", "Software", "AI", "Product", "Data", "Finance", "Mobile", "Games tester"], places: ["Leeds", "Toronto", "Remote anywhere"], kinds: ["scheme", "internship"], minPay: 0 });
  assert.ok(many.length <= MOST_REQUESTS && many.some((s) => /Toronto/.test(s.query)));
});

test("results become plain jobs, and broken ones are left out", async () => {
  const s = service(() => answer([
    card(1, { posted_on: "2026-12-01", employment_type: "full_time", salary: { min: 30000, max: 35000, currency: "GBP", period: "year" } }),
    card(2, { locations: ["Hook"] }), card(3, { url: "javascript:alert(1)" }), card(4, { title: "" }), card(5, { listed: false }), "nonsense",
  ]));
  const r = await searchOnline(UK.slice(0, 1), s.options);
  assert.equal(r.error, "");
  assert.deepEqual(r.jobs.map((j) => j.title), ["Graduate Engineer 1", "Graduate Engineer 2"]);
  assert.deepEqual(r.jobs[0], { from: ONLINE, title: "Graduate Engineer 1", company: "Ashlar Rail", places: ["Leeds"], url: "https://example.com/1", ref: "jc_1", type: "full time", pay: "£30,000 to £35,000 a year", posted: "2026-12-01" });
  assert.deepEqual(r.jobs[1].places, ["Hook, UK"], "it matched the UK, so the place is there");
});

test("each job is returned once, and spare requests fetch more pages", async () => {
  const s = service((args) => (args.cursor ? answer([card(3)]) : answer([card(1), card(args.query === "junior data" ? 2 : 1)], args.query === "junior data" ? {} : { next_cursor: "next" })));
  const r = await searchOnline(UK, s.options);
  assert.deepEqual(r.jobs.map((j) => j.ref).sort(), ["jc_1", "jc_2", "jc_3"]);
  assert.deepEqual(s.sent.map((a) => a.cursor ?? ""), ["", "", "next"]);
});

test("it never sends more than its limit", async () => {
  const s = service((_, n) => answer([card(n)], { next_cursor: `c${n}` }));
  await searchOnline(UK, s.options);
  assert.equal(s.sent.length, MOST_REQUESTS);
});

test("it stops when the service is busy or paused, and keeps what it has", async () => {
  for (const bad of [{ status: 429, body: {} }, { status: 200, body: { result: { structuredContent: { paused: true } } } }, { status: 200, body: { result: { isError: true, content: [] } } }]) {
    const s = service((_, n) => (n === 1 ? answer([card(1)]) : bad));
    const r = await searchOnline([...UK, ...UK.map((u) => ({ ...u, query: `${u.query} two` }))], s.options);
    assert.equal(s.sent.length, 2);
    assert.equal(r.jobs.length, 1);
    assert.notEqual(r.error, "");
  }
});

test("only a job the service says is gone counts as closed", async () => {
  const s = service(() => answer([{ id: "jc_1", listing: { state: "listed" } }, { id: "jc_2", listing: { state: "not_listed" } }], { not_found: ["jc_9"] }));
  assert.deepEqual(await noLongerListed(["jc_1", "jc_2", "jc_9"], s.options), new Set(["jc_2"]));
  assert.deepEqual(await noLongerListed([], s.options), new Set());
  assert.equal(s.sent.length, 1);
});

test("companies he picked are asked for by name, ten at a time, leaving half the searches for everything else", () => {
  const names = Array.from({ length: 95 }, (_, i) => `Firm ${i}`);
  const all = searchesFor(WANTS, names);
  const named = all.filter((s) => s.employers);
  assert.deepEqual(new Set(named.filter((s) => s.query === "graduate*").flatMap((s) => s.employers)), new Set(names));
  assert.ok(named.every((s) => s.employers!.length <= 10));
  assert.ok(named.length <= MOST_REQUESTS / 2 && all.length <= MOST_REQUESTS);
  assert.ok(all.some((s) => !s.employers));
});
