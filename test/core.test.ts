import assert from "node:assert/strict";
import { test } from "node:test";
import { flags, namesIn, numbersIn } from "../lib/check.ts";
import { tex, toLatex } from "../lib/latex.ts";
import { nextStep, todos } from "../lib/todo.ts";
import type { CvDoc, Fact, Job } from "../lib/types.ts";

const fact = (id: string, text: string, confirmed = true): Fact => ({ id, text, confirmed, entryId: "e", note: "" });
const doc = (text: string, facts: string[], accepted?: boolean): CvDoc => ({
  sections: [{ id: "s", title: "Summary", kind: "text", lines: [{ id: "l", text, facts, accepted }] }],
});
const check = (text: string, facts: Fact[], allowed = "") => flags(doc(text, facts.map((f) => f.id)), facts, allowed).l ?? [];

test("numbers compare by value, not spelling", () => {
  assert.deepEqual([...numbersIn("10M+ records, 10 million, 2,500+ tests").keys()], ["10000000", "2500"]);
  assert.deepEqual([...numbersIn("95%+ in four months").keys()], ["95%", "4"]);
  assert.deepEqual([...numbersIn("GPT-4o, S3 and ESP32").keys()], []);
});

test("a number that is not in the facts is flagged", () => {
  assert.equal(check("Tested with 60,000+ readings", [fact("a", "Profiled with 60,000 readings")]).length, 0);
  assert.match(check("Tested with 90,000 readings", [fact("a", "Profiled with 60,000 readings")])[0], /90,000/);
  assert.match(check("Cut time by 50%", [fact("a", "Cut time for 50 people")])[0], /50%/);
});

test("a tool or company that is not in the facts is flagged", () => {
  const f = [fact("a", "Built batch jobs in C#, .NET and AWS Lambda")];
  assert.equal(check("Built AWS jobs in C# and .NET", f).length, 0);
  assert.match(check("Built AWS jobs in C# and Kubernetes", f)[0], /Kubernetes/);
  assert.equal(check("Built C# jobs, keen to join Acme", f, "Acme").length, 0);
});

test("the first word of a sentence is not treated as a name", () => {
  assert.deepEqual(namesIn("Built an app. Tested it with Jest"), ["Jest"]);
});

test("unconfirmed, missing and absent facts are flagged; accepted lines are not", () => {
  assert.match(check("Did it", [fact("a", "Did it", false)])[0], /confirmed/);
  assert.match(flags(doc("Did it", ["gone"]), []).l[0], /No fact/);
  assert.match(flags(doc("Did it", []), []).l[0], /No fact/);
  assert.deepEqual(flags(doc("Did it", [], true), []), {});
});

test("LaTeX special characters cannot break out of the text", () => {
  assert.equal(tex("C# & 95% \\input{x} $1_a"), "C\\# \\& 95\\% \\textbackslash{}input\\{x\\} \\$1\\_a");
  const out = toLatex({ name: "A", phone: "", location: "UK", links: [] }, doc("\\write18{rm}", []));
  assert.ok(!out.includes("\\write18"));
});

const job = (j: Partial<Job>): Job => ({
  id: "1", title: "Dev", company: "Acme", location: "", closes: "", url: "", posting: "", stage: "To apply", appliedOn: "",
  assessBy: "", assessedOn: "", interviewAt: "", chasedOn: "", notes: "", fit: null, busy: "", error: "", createdAt: "", updatedAt: "", ...j,
});
const step = (j: Partial<Job>, s = {}) =>
  nextStep({ job: job(j), openQuestions: 0, hasCv: false, flagged: 0, pages: 1, ...s }, "2026-12-22")?.title;

test("each job shows only its next step", () => {
  assert.equal(step({}, { openQuestions: 2 }), "Answer 2 questions");
  assert.equal(step({}), "Write your CV");
  assert.equal(step({}, { hasCv: true, flagged: 1, openQuestions: 2 }), "Check 1 line on your CV");
  assert.equal(step({}, { hasCv: true }), "Send your application");
  assert.equal(step({ stage: "Rejected" }), undefined);
});

test("no reply appears after two weeks and restarts when chased", () => {
  assert.equal(step({ stage: "Applied", appliedOn: "2026-12-09" }), undefined);
  assert.equal(step({ stage: "Applied", appliedOn: "2026-12-08" }), "No reply from Acme");
  assert.equal(step({ stage: "Applied", appliedOn: "2026-12-01", chasedOn: "2026-12-20" }), undefined);
});

test("assessments show their deadline until done, then wait for a reply", () => {
  assert.equal(step({ stage: "Assessment" }), "Do your assessment");
  assert.equal(step({ stage: "Assessment", assessBy: "2026-12-30" }), "Do your assessment by Wed 30 December");
  assert.equal(step({ stage: "Assessment", assessBy: "2026-12-21" }), "Did you do the assessment?");
  assert.equal(step({ stage: "Assessment", assessBy: "2026-12-21", assessedOn: "2026-12-20" }), undefined);
  assert.equal(step({ stage: "Assessment", assessedOn: "2026-12-08", chasedOn: "2026-12-01" }), "No reply from Acme");
  assert.equal(step({ stage: "Assessment", assessedOn: "2026-12-01", chasedOn: "2026-12-20" }), undefined);
});

test("interviews ask for a date, then preparation, then the outcome", () => {
  assert.equal(step({ stage: "Interview" }), "Add your interview date");
  assert.equal(step({ stage: "Interview", interviewAt: "2027-01-06T14:00" }), "Prepare for your interview, Wed 6 January, 14:00");
  assert.equal(step({ stage: "Interview", interviewAt: "2026-12-21T14:00" }), "How did the interview go?");
});

test("soonest closing date comes first and unconfirmed facts come last", () => {
  const s = (id: string, closes: string) => ({ job: job({ id, closes }), openQuestions: 0, hasCv: false, flagged: 0, pages: 1 });
  const list = todos([s("a", ""), s("b", "2027-01-09"), s("c", "2027-01-02")], 1, "2026-12-22");
  assert.deepEqual(list.map((t) => t.jobId), ["c", "b", "a", undefined]);
  assert.equal(list[3].title, "Confirm 1 fact in your profile");
});
