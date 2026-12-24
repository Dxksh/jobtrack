import assert from "node:assert/strict";
import { test } from "node:test";
import { prepFlags } from "../lib/check.ts";
import { clock, splitQuestions } from "../lib/prep.ts";
import type { Entry, Fact, Job, Prep } from "../lib/types.ts";

test("pasted questions lose their numbering, blanks and repeats", () => {
  assert.deepEqual(splitQuestions("1. Why us?\n\n2) Why now?\n- Why you?\r\n• Why us?\n3 things you did well?"), ["Why us?", "Why now?", "Why you?", "3 things you did well?"]);
  assert.equal(splitQuestions(Array.from({ length: 40 }, (_, i) => `Question ${i}?`).join("\n")).length, 15);
});

test("the clock shows minutes and seconds", () => assert.deepEqual([clock(0), clock(65), clock(120)], ["0:00", "1:05", "2:00"]));

test("notes are checked like answers, but may be only about the employer", () => {
  const facts: Fact[] = [{ id: "f", entryId: "e", text: "Built a Python import, Dec 2025 to September 2026", confirmed: true, note: "" }];
  const job = { title: "Engineer", company: "Acme", location: "York", posting: "Acme runs Kafka pipelines." } as Job;
  const check = (p: Partial<Prep>) =>
    prepFlags({ question: "Why?", open: "", points: [], notes: "", facts: [], accepted: false, ...p } as Prep, job, facts, [{ id: "e", title: "Dev", org: "Calder", location: "", dates: "" }] as Entry[]);
  assert.deepEqual(check({ open: "Acme runs pipelines.", points: ["They use Kafka"] }), []);
  assert.deepEqual(check({ open: "I built a Python import.", facts: ["f"] }), []);
  assert.match(check({ open: "I built a Python import.", points: ["It saved 30 hours"], facts: ["f"] })[0], /30/);
  assert.match(check({ open: "I am excited by pipelines." })[0], /reason or feeling/);
  assert.match(check({ open: "I'd like to work on pipelines." })[0], /reason or feeling/);
  assert.deepEqual(check({ open: "I built a Python import at Calder in December and Sept.", facts: ["f"] }), []);
  assert.deepEqual(check({ open: "I am excited by pipelines.", accepted: true }), []);
});
