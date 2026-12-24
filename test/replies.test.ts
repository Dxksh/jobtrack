import assert from "node:assert/strict";
import { test } from "node:test";
import { replyFlags } from "../lib/check.ts";
import { addNotes, lengthNote, overBy } from "../lib/replies.ts";
import type { Entry, Fact, Job, Reply } from "../lib/types.ts";

const reply = (r: Partial<Reply>): Reply => ({
  id: "r", jobId: "j", question: "Why us?", limit: 0, unit: "words", notes: "", text: "", facts: [], ask: [], accepted: false, writing: false, error: "", ...r,
});
const facts: Fact[] = [{ id: "f", entryId: "e", text: "Built a Python import for 40 staff", confirmed: true, note: "" }];
const entries = [{ id: "e", kind: "experience", title: "Data Engineer", org: "Calder", location: "Leeds", dates: "2024 – 2025" }] as Entry[];
const job = { title: "Engineer", company: "Acme", location: "York", posting: "Acme uses Kafka. 900 people work here." } as Job;
const check = (r: Partial<Reply>) => replyFlags(reply({ facts: ["f"], ...r }), job, facts, entries);

test("length is counted in the form's own unit", () => {
  assert.equal(lengthNote(reply({ text: "one two  three\n\nfour", limit: 5 })), "4 of 5 words");
  assert.equal(lengthNote(reply({ text: "one two three", limit: 2 })), "1 word over the limit");
  assert.equal(lengthNote(reply({ text: "abc de ", limit: 5, unit: "characters" })), "1 character over the limit");
  assert.equal(overBy(reply({ text: "one two three" })), 0);
});

test("his answers join his earlier notes, and blanks are skipped", () => {
  assert.equal(addNotes("Old note", ["What was hard?", "Why?"], ["", " The scale "]), "Old note\n\nWhy?\nThe scale");
});

test("an answer backed by facts passes, and made-up details are flagged", () => {
  assert.deepEqual(check({ text: "At Calder I built a Python import for 40 staff. Acme uses Kafka too." }), []);
  assert.match(check({ text: "I built a Python import for 900 staff." })[0], /900/);
  assert.match(check({ text: "I built the import in Rust." })[0], /Rust/);
  assert.match(check({ text: "Python work.", facts: ["gone"] })[0], /no longer/);
});

test("reasons and feelings need his own notes", () => {
  assert.match(check({ text: "I am passionate about data." })[0], /reason or feeling/);
  assert.deepEqual(check({ text: "I enjoy working with data.", notes: "I like working with data", facts: [] }), []);
  assert.match(check({ text: "I work hard.", facts: [] })[0], /Nothing in your profile/);
});
