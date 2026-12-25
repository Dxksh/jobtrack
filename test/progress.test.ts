import assert from "node:assert/strict";
import { test } from "node:test";
import { lastDate, nextDate, stepsDone } from "../lib/progress.ts";
import { STAGES } from "../lib/types.ts";

const none = { stage: "To apply", closes: "", appliedOn: "", assessBy: "", assessedOn: "", interviewAt: "", chasedOn: "", updatedAt: "2026-12-02" } as const;
const next = (j: object) => nextDate({ ...none, ...j }, "2026-12-22");
const last = (j: object) => lastDate({ ...none, ...j });

test("each stage fills one more step, and a rejected job fills none", () => {
  assert.deepEqual(STAGES.map(stepsDone), [1, 2, 3, 4, 5, 0]);
});

test("the next date belongs to the job's stage", () => {
  const all = { closes: "2027-01-09", assessBy: "2027-01-03", interviewAt: "2027-01-05T10:30" };
  assert.equal(next({ ...all }), "closes 9 Jan");
  assert.equal(next({ ...all, stage: "Assessment" }), "due 3 Jan");
  assert.equal(next({ ...all, stage: "Interview" }), "5 Jan, 10:30");
  for (const stage of ["Applied", "Offer", "Rejected"]) assert.equal(next({ ...all, stage }), "");
});

test("a date that has passed says so", () => {
  assert.equal(next({ closes: "2026-12-22" }), "closes 22 Dec");
  assert.equal(next({ closes: "2026-12-21" }), "closed 21 Dec");
  assert.equal(next({ stage: "Assessment", assessBy: "2026-12-21" }), "was due 21 Dec");
  assert.equal(next({ stage: "Assessment", assessBy: "2026-12-21", assessedOn: "2026-12-19" }), "done 19 Dec");
});

test("a job without a date shows none", () => {
  for (const stage of STAGES) assert.equal(next({ stage }), "");
});

test("a recent application shows the last thing that happened", () => {
  assert.equal(last({ stage: "Applied", appliedOn: "2026-12-18" }), "Sent 18 Dec");
  assert.equal(last({ stage: "Applied", appliedOn: "2026-12-01", chasedOn: "2026-12-20" }), "Chased 20 Dec");
  assert.equal(last({ stage: "Assessment", appliedOn: "2026-12-04", assessedOn: "2026-12-19" }), "Done 19 Dec");
  assert.equal(last({ stage: "Assessment", assessedOn: "2026-12-19", chasedOn: "2026-12-10" }), "Done 19 Dec");
  assert.equal(last({ stage: "Assessment", assessedOn: "2026-12-01", chasedOn: "2026-12-20" }), "Chased 20 Dec");
  assert.equal(last({ stage: "Rejected", appliedOn: "2026-11-12" }), "2 Dec");
  assert.equal(last({ stage: "Applied" }), "2 Dec");
});
