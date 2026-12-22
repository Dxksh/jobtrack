import type { CvDoc, CvEntry, Line } from "./types.ts";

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
