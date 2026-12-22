import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { namesAnother, splitAnswers } from "../lib/answers.ts";
import { letterFlags } from "../lib/check.ts";
import { letterToLatex } from "../lib/latex.ts";
import { buildParagraphs, letterRequest } from "../lib/prompts.ts";
import type { Entry, Fact, Job, Letter, Paragraph, Seed } from "../lib/types.ts";

const seed: Seed = JSON.parse(readFileSync(new URL("../seed/demo.json", import.meta.url), "utf8"));
const entries: Entry[] = seed.entries.map((e) => ({ org: "", location: "", dates: "", right: "", links: [], ...e }));
const facts: Fact[] = seed.entries.flatMap((e) =>
  e.facts.map((f) => ({ id: f.id, entryId: e.id, text: f.text, confirmed: f.confirmed !== false, note: "" })));
const job = { title: "Data Engineer", company: "Northwind", location: "Leeds", posting: "Join the Grid Insights team of 25. We run wind farms." } as Job;
const problems = (text: string, p: Partial<Paragraph> = {}, l: Partial<Letter> = {}) => {
  const letter: Letter = { paragraphs: [{ id: "p", text, facts: [], from: [], ...p }], address: "", whyRole: "", whyCompany: "", pages: 1, updatedAt: "", ...l };
  return letterFlags(letter, job, facts, entries).p ?? [];
};

test("a paragraph backed by facts, their headings and the posting's names is fine", () => {
  assert.deepEqual(problems("At Calder Analytics, I built an import that loads 4 million readings. I’d bring that to Grid Insights.", { facts: ["cal-import"], from: ["posting"] }), []);
});

test("numbers from the posting and names from nowhere are flagged", () => {
  assert.match(problems("I built an import for a team of 25.", { facts: ["cal-import"], from: ["posting"] })[0], /25/);
  assert.match(problems("I built an import with Kafka.", { facts: ["cal-import"] })[0], /Kafka/);
  assert.match(problems("I am a good fit.")[0], /Nothing in your profile/);
  assert.match(problems("I prepared reports.", { facts: ["cal-reports"] })[0], /confirmed/);
});

test("a reason he didn't give is flagged", () => {
  const text = "I am drawn to Northwind because you run wind farms.";
  assert.match(problems(text, { from: ["posting"] })[0], /your own answers/);
  assert.deepEqual(problems(text, { from: ["company"] }, { whyCompany: "They run wind farms" }), []);
  assert.match(problems(text, { from: ["company"] })[0], /Nothing in your profile/);
});

test("accepted and standard paragraphs are left alone", () => {
  assert.deepEqual(problems("Made up 99", { accepted: true }), []);
  assert.deepEqual(problems("Dear Someone Else,", { standard: true }), []);
});

test("the request only carries reasons he gave, confirmed facts and no contact details", () => {
  const ask = (whyRole: string) => letterRequest({ posting: "Job", title: "Dev", company: "Acme", entries, facts, whyRole, whyCompany: "", note: "", words: 300 });
  const { system, prompt, schema } = ask("I like data");
  assert.ok(prompt.includes("<why_this_role>\nI like data"));
  assert.ok(!prompt.includes("<why_this_company>"));
  assert.ok(system.includes("haven't said why they want this company"));
  assert.ok(!JSON.stringify(schema).includes('"company"'));
  assert.ok(!prompt.includes("cal-reports"));
  assert.ok(!(system + prompt).includes(seed.contact.phone) && !(system + prompt).includes(seed.contact.name));
});

test("the greeting and thanks are added around Claude's paragraphs", () => {
  const got = buildParagraphs("Acme", { paragraphs: [{ text: " Hello ", facts: [], from: [] }, { text: " ", facts: [], from: [] }] });
  assert.deepEqual(got.map((p) => p.text), ["Dear Acme Recruitment Team,", "Hello", "Thank you for considering my application."]);
  assert.match(buildParagraphs("", { paragraphs: [] })[0].text, /Hiring Manager/);
});

test("a letter's text can't add LaTeX commands, and its address keeps its lines", () => {
  const out = letterToLatex(seed.contact, "R&D", { paragraphs: [{ id: "p", text: "\\write18{rm}", facts: [], from: [] }], address: "1 High St\nLeeds", whyRole: "", whyCompany: "", pages: 1, updatedAt: "" });
  assert.ok(!out.includes("\\write18"));
  assert.ok(out.includes("1 High St\\\\\nLeeds"));
  assert.ok(out.includes("R\\&D"));
});

test("pasted answers split at each question", () => {
  assert.deepEqual(splitAnswers("Notice period?\nOne month.\n\nStrengths? \r\nA\n\nB\n"), [
    { question: "Notice period?", answer: "One month." }, { question: "Strengths?", answer: "A\n\nB" }]);
  assert.deepEqual(splitAnswers("\nJust text"), [{ question: "", answer: "Just text" }]);
});

test("an answer naming another tracked company is spotted", () => {
  const tracked = ["Fieldnote Ltd", "Arm", "", "Northwind"];
  assert.equal(namesAnother("I follow Fieldnote's work", tracked, "Northwind"), "Fieldnote");
  assert.equal(namesAnother("I follow Northwind", tracked, "Northwind Limited"), undefined);
  assert.equal(namesAnother("Army cadets, with my arm in a sling", tracked), undefined);
});
