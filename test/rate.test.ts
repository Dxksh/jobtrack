import assert from "node:assert/strict";
import { test } from "node:test";
import type { Judged } from "../lib/match.ts";
import { byBest, label, preferences, profile } from "../lib/rate.ts";
import type { Want } from "../lib/types.ts";

const best: Judged = {
  role: { name: "software", grade: 1, sponsorPay: 38_290 }, place: { name: "London", grade: 1, uk: true }, kind: { name: "scheme", label: "Graduate scheme", grade: 1, months: 0 },
  pay: { said: "£40,000", low: 40_000, high: 40_000 }, sponsorship: { says: "offers", quote: "We sponsor", matters: true }, favourite: null, warnings: [], hidden: null, lower: false, abroad: false,
};
const rate = (change: Partial<Judged> = {}, register: Parameters<typeof preferences>[1] = "listed") => preferences({ ...best, ...change }, register, 30_000);
const says = (s: Judged["sponsorship"]["says"], matters = true) => ({ sponsorship: { says: s, quote: "", matters } });

test("a job with everything he wants gets 100, the same way each time", () => {
  assert.equal(rate().score, 100);
  assert.deepEqual(rate(), rate());
  assert.deepEqual(rate().parts.map((p) => p.weight), [30, 25, 20, 15, 10]);
});

test("sponsorship counts most", () => {
  assert.equal(rate(says("refuses")).score, 73);
  assert.equal(rate(says("silent")).score, 91);
  assert.equal(rate(says("silent"), "unsure").score, 85);
  assert.equal(rate(says("silent"), "missing").score, 79);
  assert.equal(rate(says("unclear")).score, 91);
});

test("anything not stated is left out and named, never scored low", () => {
  const r = rate({ pay: null });
  assert.equal(r.score, 100);
  assert.deepEqual(r.missing, ["pay"]);
  assert.deepEqual(rate({ pay: { said: "£16 per hour", low: null, high: null } }).missing, ["yearly pay"]);
  assert.deepEqual(rate({ place: { name: "", grade: null, uk: null }, kind: null, role: { name: "early careers", grade: null, sponsorPay: 33_400 } }).missing, ["kind of job", "role", "place"]);
  assert.deepEqual(rate(says("silent"), null).missing, ["sponsor register"]);
});

test("sponsorship that doesn’t matter is left out without being called missing", () => {
  const r = rate(says("refuses", false));
  assert.equal(r.score, 100);
  assert.deepEqual(r.missing, []);
  assert.ok(!r.parts.some((p) => p.name === "Sponsorship"));
});

test("a job abroad doesn’t beat the same job in the UK, as it can’t keep him here", () => {
  const abroad = rate({ ...says("silent", false), abroad: "visa" });
  assert.equal(abroad.score, 85);
  assert.ok(abroad.score! < rate(says("silent")).score!);
  assert.deepEqual(abroad.missing, []);
});

test("where he can already work, a job rates the same as one at a UK company on the register", () => {
  assert.equal(rate({ ...says("silent", false), abroad: "settled" }).score, rate(says("silent")).score);
});

test("pay is judged from the lower end", () => {
  const pay = (low: number, high = low) => rate({ pay: { said: "", low, high } }).score;
  assert.equal(pay(38_290), 100);
  assert.equal(pay(32_000, 40_000), 96);
  assert.equal(pay(30_000), 96);
  assert.equal(pay(29_999), 92);
});

test("the label needs both ratings", () => {
  assert.equal(label(null, 95), null);
  assert.deepEqual([[80, 80], [79, 80], [65, 65], [64, 65], [50, 50], [49, 50]].map(([p, q]) => label(p, q)), ["Strong match", "Worth applying", "Worth applying", "Maybe", "Maybe", "Unlikely"]);
});

test("jobs with a graduation year that leaves him out come last", () => {
  const list = [{ score: 95, lower: true, missing: [] }, { score: 60, lower: false, missing: [] }, { score: 80, lower: false, missing: [] }];
  assert.deepEqual(list.sort(byBest).map((j) => j.score), [80, 60, 95]);
  const sure = [{ score: 90, lower: false, missing: ["role", "pay"] }, { score: 90, lower: false, missing: [] }];
  assert.equal(sure.sort(byBest)[0].missing.length, 0, "a tie goes to the job we know more about");
});

test("a scheme at a company he picked beats the same job elsewhere", () => {
  const permanent = { name: "permanent", label: "Permanent", grade: 0.9, months: 0 } as const;
  const [scheme, other, notPicked] = [rate({ favourite: true }), rate({ favourite: true, kind: permanent }), rate({ favourite: false })].map((r) => r.score!);
  assert.ok(scheme > other && other > notPicked);
  assert.equal(scheme, 100);
  assert.ok(rate({ ...says("silent"), favourite: true, place: { name: "Hull", grade: 0.7, uk: true } }).score! > rate({ ...says("silent"), favourite: false }).score!);
});

test("the profile rating counts must-haves three times as much as a bonus, and is the same every time", () => {
  const want = (weight: Want["weight"], match: Want["match"]): Want => ({ need: "", why: "", weight, match });
  const list = [want("essential", "yes"), want("important", "partly"), want("nice", "no")];
  assert.equal(profile(list), 67);
  assert.equal(profile([...list].reverse()), 67);
  assert.equal(profile([want("essential", "unconfirmed"), want("important", "partly"), want("nice", "partly")]), 50);
  assert.equal(profile(list.slice(1)), null);
  assert.equal(profile([...list, want(undefined, "yes")]), null);
});

test("a job that wants far more experience is Maybe at best", () => {
  assert.deepEqual([label(100, 100, true), label(20, 20, true)], ["Maybe", "Unlikely"]);
});
