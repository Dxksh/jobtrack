import assert from "node:assert/strict";
import { test } from "node:test";
import { changeSummary, compareItems, compareWords, lineChange } from "../lib/diff.ts";

const marked = (pieces: { text: string; changed: boolean }[]) => pieces.filter((p) => p.changed).map((p) => p.text);
const line = (text: string, was?: string | null) => ({ id: text, text, facts: [], was });

test("cut words are marked in the old wording and new words in the new one", () => {
  const d = compareWords("Built nightly jobs in Python, with retries", "Built batch jobs in Python");
  assert.deepEqual(marked(d.before), ["nightly", "with retries"]);
  assert.deepEqual(marked(d.after), ["batch"]);
});

test("both wordings can be put back together", () => {
  const [a, b] = ["Python, SQL, Java (some), C", "SQL, Python, Java (some)"];
  const d = compareWords(a, b);
  assert.equal(d.before.map((p) => p.text).join(" "), a);
  assert.equal(d.after.map((p) => p.text).join(" "), b);
});

test("moved commas are ignored unless they are the only change", () => {
  assert.deepEqual(marked(compareWords("SQL, Java, C", "SQL, Java").after), []);
  assert.deepEqual(marked(compareWords("SQL, Java", "SQL Java").after), ["SQL"]);
});

test("the summary counts new, changed and unchanged lines", () => {
  assert.equal(lineChange(line("a")), "new");
  const s = changeSummary([line("a", "b"), line("c", "d"), line("e", null), line("f", "f")], "Data");
  assert.equal(s.count + s.rest, "2 lines changed and 1 new, compared with your Data CV. The other line is the same.");
  assert.equal(changeSummary([line("a", null)], "Data").count, "1 new line");
  assert.equal(changeSummary([line("a", "a")], "Data").rest, "Every line is the same as on your Data CV.");
});

test("a row of skills in a new order marks only what moved", () => {
  const { after } = compareItems(["Python", "TypeScript", "C#", "SQL", "Java"], ["Python", "SQL", "TypeScript", "C#", "Java"]);
  assert.deepEqual(after, [{ text: "Python,", changed: false }, { text: "SQL,", changed: true }, { text: "TypeScript, C#, Java", changed: false }]);
  assert.deepEqual(compareItems(["A", "B"], ["A", "C", "B"]).after.map((p) => p.changed), [false, true, false]);
  assert.deepEqual(compareItems(["A", "B"], ["A", "B"]).after, [{ text: "A, B", changed: false }]);
});
