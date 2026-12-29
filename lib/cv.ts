import type { Change, CvDoc, CvEntry, Line, Plan } from "./types.ts";

export type Placed = { line: Line; entry: CvEntry | null; kind: "text" | "skills" | "entries" };

export function placedLines(doc: CvDoc): Placed[] {
  return doc.sections.flatMap((s): Placed[] =>
    s.kind === "entries"
      ? s.entries.flatMap((entry) => entry.lines.map((line) => ({ line, entry, kind: s.kind })))
      : s.lines.map((line) => ({ line, entry: null, kind: s.kind })),
  );
}

/** Returns a copy with `change` applied to every line. Returning null removes the line. */
export function mapLines(doc: CvDoc, change: (line: Line) => Line | null): CvDoc {
  const keep = (lines: Line[]) => lines.map(change).filter((l) => l !== null);
  return {
    sections: doc.sections.map((s) =>
      s.kind === "entries"
        ? { ...s, entries: s.entries.map((e) => ({ ...e, lines: keep(e.lines) })) }
        : { ...s, lines: keep(s.lines) },
    ),
  };
}

/** The CV with the ticked changes in place, and anything done by hand on top. */
export function compose({ base, changes, own }: Plan): CvDoc {
  const on = changes.filter((c) => c.on);
  const edits: Change["edits"] = Object.assign({}, ...on.map((c) => c.edits));
  const byHand = (l: Line): Line | null => {
    const o = own[l.id];
    if (o?.removed) return null;
    const line = o?.text ? { ...l, text: o.text, own: true } : l;
    return o?.accepted ? { ...line, accepted: true } : line;
  };
  const doc = mapLines(base, (l) => {
    const edit = edits[l.id];
    const line = { ...l, was: l.text };
    if (edit === null && !own[l.id]?.text) return null;
    return byHand(edit ? { ...line, ...edit } : line);
  });
  for (const { add } of on) {
    const section = add && doc.sections.find((s) => s.id === add.sectionId);
    const line = add && byHand(add.line);
    if (!line || section?.kind !== "entries") continue;
    const home = section.entries.find((e) => e.entryId === add.entry.entryId);
    if (home) home.lines.push(line);
    else section.entries.splice(section.entries.findLastIndex((e) => e.style === add.entry.style) + 1, 0, { ...add.entry, lines: [line] });
  }
  return doc;
}

/** Lines of the original that the CV no longer has. */
export function leftOutOf(plan: Plan): Line[] {
  const have = new Set(placedLines(compose(plan)).map((p) => p.line.id));
  return placedLines(plan.base).map((p) => p.line).filter((l) => !have.has(l.id));
}

/** The lines a change touches. */
export const linesIn = (c: Change) => [...Object.keys(c.edits), ...(c.add ? [c.add.line.id] : [])];

/** The skills in a row. A comma inside brackets doesn't end one. */
export const skillsIn = (text: string) => text.split(/,\s*(?![^()]*\))/).map((s) => s.trim()).filter(Boolean);
