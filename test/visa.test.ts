import assert from "node:assert/strict";
import { test } from "node:test";
import { addMonths } from "../lib/dates.ts";
import { findSponsor, nameKey, parseRegister } from "../lib/sponsors.ts";
import type { VisaChoice, VisaSignal } from "../lib/types.ts";
import { appearsIn, visaView } from "../lib/visa.ts";

const CSV = `"Organisation Name","Town/City","County","Type & Rating","Route"
Acme UK Limited,London,,Worker (A rating),Skilled Worker
Acme UK Limited,London,,Worker (A rating),Global Business Mobility: Senior or Specialist Worker
"Bright, Sons & Co Ltd ",Leeds,,Worker (A rating),Skilled Worker
Harbour Ltd T/A Blue Cafe,Hull,,Worker (A rating),Skilled Worker
Little Stars Nursery @ University of Marlow,Marlow,,Worker (A rating),Skilled Worker
University of Marlow,Marlow,,Worker (A rating),Skilled Worker
Lapsed Ltd,York,,Worker (B rating),Skilled Worker
Religious Trust,Bath,,Temporary Worker (A rating),Religious Worker
`;
const sponsors = parseRegister(CSV);
const match = (name: string) => findSponsor(name, sponsors).match?.name;

test("the register keeps one row per company that can sponsor skilled workers", () => {
  assert.deepEqual(sponsors.map((s) => s.name), ["Acme UK Limited", "Bright, Sons & Co Ltd", "Harbour Ltd T/A Blue Cafe", "Little Stars Nursery @ University of Marlow", "University of Marlow"]);
  assert.throws(() => parseRegister("Name,Town\nA,B"), /column/);
});

test("company names match without legal endings, and never on part of a name", () => {
  assert.equal(nameKey("The Acme Group (UK) Ltd."), "acme");
  assert.equal(match("ACME"), "Acme UK Limited");
  assert.equal(match("Bright, Sons and Co"), "Bright, Sons & Co Ltd");
  assert.equal(match("Harbour"), "Harbour Ltd T/A Blue Cafe");
  assert.equal(match("University of Marlow"), "University of Marlow");
  assert.equal(match("Marlow"), undefined);
  assert.equal(findSponsor("", sponsors).match, null);
});

test("a trading name is offered, never accepted", () => {
  const list = [
    { name: "Corner Solutions Limited T/A Beacon", town: "Hull" }, { name: "Beacon Energy Limited", town: "London" },
    { name: "Fern Ltd trading as The Beacon", town: "York" },
  ];
  assert.equal(findSponsor("Beacon", list).match, null);
  assert.deepEqual(findSponsor("Beacon", list).close.map((s) => s.town), ["London", "Hull", "York"]);
  const own = { name: "Beacon UK Ltd", town: "Leeds" };
  assert.deepEqual(findSponsor("Beacon", [...list, own]), { match: own, close: [] });
});

test("near names are offered, closest first", () => {
  assert.deepEqual(findSponsor("Acme Investments", sponsors).close.map((s) => s.name), ["Acme UK Limited"]);
  assert.equal(findSponsor("Marlow", sponsors).close.length, 2);
  assert.deepEqual(findSponsor("Nothing Like It", sponsors).close, []);
});

test("the quick lookup gives the same answers as reading the whole list", () => {
  const list = [{ name: "Acme Rail Services Ltd", town: "A" }, { name: "Rail Acme", town: "B" }, { name: "Acme", town: "C" }, { name: "Services Acme Rail", town: "D" }];
  assert.deepEqual(findSponsor("Acme Rail", list).close.map((s) => s.town), ["A", "C", "D"]);
  assert.equal(findSponsor("acme", list).match?.town, "C");
});

test("months are added without spilling into the next one", () => {
  assert.equal(addMonths("2027-08-31", 6), "2028-02-29");
  assert.equal(addMonths("2027-03-31", 12), "2028-03-31");
  assert.equal(addMonths("2028-02-28", -12), "2027-02-28");
});

const POSTING = "A 12-month contract. We cannot offer visa sponsorship. Sponsorship is available. You need a permanent right to work.";
const SILENT: VisaSignal = { sponsorship: "silent", quote: "", months: 0, start: "", end: "", termQuote: "" };
const NONE: VisaChoice = { setAside: false, sponsor: null, noneOfThese: false };
const view = (signal: Partial<VisaSignal>, more: Partial<Parameters<typeof visaView>[0]> = {}) =>
  visaView({
    signal: { ...SILENT, ...signal }, posting: POSTING, visa: { name: "Graduate visa", ends: "2028-06-30" }, company: "Acme", choice: NONE,
    register: { date: "2026-12-22", ...findSponsor("Acme", sponsors) }, added: "2026-12-22", today: "2026-12-22", ...more,
  });
const refuses = { sponsorship: "refuses", quote: "We cannot offer visa sponsorship" } as const;
const contract = { months: 12, termQuote: "A 12-month contract" };

test("a contract that ends before the visa makes sponsorship irrelevant", () => {
  const v = view({ ...refuses, ...contract, start: "2027-03-31" });
  assert.match(v.say, /doesn’t matter/);
  assert.match(v.detail!, /March 2028/);
  assert.match(view({ ...refuses, ...contract, start: "2027-09-30" }).say, /won’t sponsor you after/);
  assert.match(view({ ...refuses, months: 0, end: "2028-06-30", termQuote: "A 12-month contract" }).say, /doesn’t matter/);
});

test("a contract with no start date says when he would need to start", () => {
  assert.match(view(contract).detail!, /start by June 2027/);
  assert.match(view({ ...refuses, ...contract, months: 18 }).say, /won’t sponsor/);
});

test("a permanent right to work is a blocker, even for a short contract", () => {
  const v = view({ ...contract, start: "2027-01-31", sponsorship: "permanent", quote: "You need a permanent right to work." });
  assert.equal(v.blocker, true);
  assert.equal(v.setAside, "Ignore this");
});

test("a quote that isn’t in the posting is not believed", () => {
  assert.ok(appearsIn("we CANNOT offer\nvisa sponsorship", POSTING));
  assert.ok(!appearsIn("", POSTING));
  assert.match(view({ sponsorship: "offers", quote: "We love to sponsor visas" }).say, /doesn’t say whether/);
  assert.match(view({ ...refuses, ...contract, start: "2027-01-31", termQuote: "a 12 week contract" }).say, /won’t sponsor/);
  assert.match(view({ sponsorship: "offers", quote: "Sponsorship is available" }).say, /They offer/);
});

test("a silent posting falls back to the register", () => {
  assert.match(view({}).detail!, /Acme UK Limited, London/);
  const near = { company: "Acme Investments", register: { date: "2026-12-22", ...findSponsor("Acme Investments", sponsors) } };
  assert.equal(view({}, near).pick?.length, 1);
  assert.equal(view({}, { ...near, choice: { ...NONE, noneOfThese: true } }).pick, undefined);
  assert.match(view({}, { ...near, choice: { ...NONE, sponsor: sponsors[0] } }).say, /can sponsor/);
  assert.equal(view({}, { register: null }).next, "download");
  assert.match(view({}, { company: "" }).say, /name the company/);
});

test("an end date in the past asks for a new one", () => {
  assert.equal(view({}, { today: "2028-07-01" }).next, "profile");
});
