import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import type { Check, Company, FoundJob } from "../lib/types.ts";

// Set before the database is loaded, so tests never open the real one.
const folder = mkdtempSync(path.join(tmpdir(), "jobtrack-test-"));
process.env.JOBTRACK_DATA = folder;
process.env.JOBTRACK_DEMO = "1";
const db = await import("../lib/db.ts");
after(() => rmSync(folder, { recursive: true, force: true }));

const company: Omit<Company, "id"> = { name: "Ashlar Rail", sponsor: null, system: "", address: "", on: true, rules: [] };
const found: Omit<FoundJob, "id"> = {
  title: "Graduate Data Engineer", company: "Ashlar Rail", places: ["Leeds"], url: "https://example.com/1", sources: [{ name: "Example", url: "https://example.com/1" }],
  type: "", posted: "", closes: "2027-01-09", posting: "", unopened: "", status: "open", shown: false, jobId: "", firstSeen: "2026-12-22", lastSeen: "2026-12-22",
};

test("what he is looking for is empty until he says", () => {
  assert.equal(db.wants(), null);
  const wants = { roles: ["Data engineer"], places: ["Leeds", "Rest of the UK"], kinds: ["scheme" as const], minPay: 30_000 };
  db.saveWants(wants);
  assert.deepEqual(db.wants(), wants);
  assert.ok(db.visa(), "his visa is untouched");
});

test("companies keep their order and can be changed", () => {
  const id = db.addCompany(company);
  db.addCompany({ ...company, name: "Tidewell Water" });
  db.updateCompany(id, { on: false });
  assert.deepEqual(db.companies().map((c) => [c.name, c.on]), [["Ashlar Rail", false], ["Tidewell Water", true]]);
});

test("found jobs can be added, changed and read back", () => {
  const id = db.addFound(found);
  db.updateFound(id, { status: "dismissed" });
  assert.deepEqual(db.foundJobs(), [{ ...found, id, status: "dismissed" }]);
  assert.throws(() => db.updateFound("nope", { status: "open" }), /nope/);
});

test("the last check is the newest one", () => {
  const run: Omit<Check, "id"> = { startedAt: "2026-12-22T08:14", finishedAt: "", sources: [] };
  assert.equal(db.lastCheck(), null);
  db.addCheck({ ...run, startedAt: "2026-12-21T08:14" });
  const id = db.addCheck(run);
  db.updateCheck(id, { finishedAt: "2026-12-22T08:16", sources: [{ name: "Example", seen: 12, error: "" }] });
  assert.deepEqual(db.lastCheck(), { ...run, id, finishedAt: "2026-12-22T08:16", sources: [{ name: "Example", seen: 12, error: "" }] });
});
