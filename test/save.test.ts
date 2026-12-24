import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { saveNew } from "../lib/save.ts";

test("saving never replaces a file and can't leave the folder", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "jobtrack-"));
  try {
    assert.equal(await saveNew(dir, "A CV - Acme", Buffer.from("one")), "A CV - Acme.pdf");
    assert.equal(await saveNew(dir, "A CV - Acme", Buffer.from("two")), "A CV - Acme 2.pdf");
    assert.equal(await readFile(path.join(dir, "A CV - Acme.pdf"), "utf8"), "one");
    assert.equal(await saveNew(dir, "A CV - ../../x", Buffer.from("x")), "A CV - ....x.pdf");
    await assert.rejects(saveNew(path.join(dir, "missing"), "A", Buffer.from("x")));
  } finally {
    await rm(dir, { recursive: true });
  }
});
