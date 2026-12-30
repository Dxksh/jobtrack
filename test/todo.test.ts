import assert from "node:assert/strict";
import { test } from "node:test";
import { headline } from "../lib/todo.ts";

const none = { stage: "To apply", closes: "", assessBy: "", assessedOn: "", interviewAt: "" } as const;
const say = (jobs: object[], fresh = 0) => headline(jobs.map((j) => ({ ...none, ...j })), fresh, "2026-12-29");

test("Home's line gives the nearest date and how many new jobs there are", () => {
  const jobs = [{ closes: "2027-01-09" }, { stage: "Assessment", assessBy: "2027-01-03" }, { stage: "Interview", interviewAt: "2027-01-05T14:00" }];
  assert.equal(say(jobs, 1), "Assessment due in 5 days. One new job worth a look.");
  assert.equal(say(jobs.slice(0, 1), 3), "Application closes in 11 days. 3 new jobs worth a look.");
  assert.equal(say(jobs.slice(2)), "Interview in 7 days.");
});

test("today and tomorrow are said in words", () => {
  assert.equal(say([{ stage: "Interview", interviewAt: "2026-12-29T14:00" }]), "Interview today at 14:00.");
  assert.equal(say([{ stage: "Interview", interviewAt: "2026-12-30T09:30" }]), "Interview tomorrow at 09:30.");
  assert.equal(say([{ stage: "Assessment", assessBy: "2026-12-29" }]), "Assessment due today.");
  assert.equal(say([{ closes: "2026-12-30" }]), "Application closes tomorrow.");
});

test("dates that no longer matter are left out", () => {
  assert.equal(say([]), "");
  assert.equal(say([{ closes: "2026-12-28" }, { stage: "Applied", closes: "2027-01-09" }, { stage: "Assessment", assessBy: "2027-01-03", assessedOn: "2026-12-28" }, { stage: "Interview" }]), "");
});
