import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";

// The app looks for its data in the folder it is started from, so an empty one stands in for the project here.
const start = process.cwd();
const folder = mkdtempSync(path.join(tmpdir(), "jobtrack-test-"));
process.chdir(folder);
delete process.env.JOBTRACK_DATA;
const db = await import("../lib/db.ts");
after(() => {
  process.chdir(start);
  rmSync(folder, { recursive: true, force: true });
});

test("a test can't open the real data, even if it forgets to choose its own folder", () => {
  assert.throws(() => db.jobs(), /real data folder/);
  assert.ok(!existsSync(path.join(folder, "data")));
});
