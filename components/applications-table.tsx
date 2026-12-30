"use client";

import Link from "next/link";
import { useOptimistic, useState, useTransition } from "react";
import { setStage } from "@/app/actions";
import { day } from "@/lib/dates";
import { nextDate, type Dates } from "@/lib/progress";
import { STAGES, type Stage } from "@/lib/types";
import { Progress } from "./bits";

type Row = Dates & { id: string; title: string; company: string; applied: string; cv: string; updated: string };
type Key = "title" | "stage" | "applied" | "cv" | "updated";

const COLUMNS: { key: Key; label: string; up: string; down: string }[] = [
  { key: "title", label: "Job", up: "A to Z", down: "Z to A" },
  { key: "stage", label: "Stage", up: "first stage first", down: "last stage first" },
  { key: "cv", label: "CV", up: "A to Z", down: "Z to A" },
  { key: "applied", label: "Applied", up: "oldest first", down: "newest first" },
  { key: "updated", label: "Last update", up: "oldest first", down: "newest first" },
];
const newestFirst = (key: Key) => key === "applied" || key === "updated";
const sortValue = (r: Row, key: Key) => (key === "stage" ? String(STAGES.indexOf(r.stage)) : r[key].toLowerCase());

export function ApplicationsTable({ rows, cvNames, initialStage, today }: { rows: Row[]; cvNames: string[]; initialStage: Stage | ""; today: string }) {
  const [stage, setStageFilter] = useState<Stage | "">(initialStage);
  const [query, setQuery] = useState("");
  const [cv, setCv] = useState("");
  const [sort, setSort] = useState<{ key: Key; down: boolean }>({ key: "updated", down: true });
  const [, start] = useTransition();
  const [shown, move] = useOptimistic(rows, (all, m: { id: string; stage: Stage }) =>
    all.map((r) => (r.id === m.id ? { ...r, stage: m.stage } : r)));

  if (!rows.length)
    return <p className="card sub">No applications yet. <Link href="/add">Add a job</Link> to start.</p>;

  const found = shown.filter(
    (r) => `${r.title} ${r.company}`.toLowerCase().includes(query.trim().toLowerCase()) && (!cv || r.cv === cv));
  const list = found
    .filter((r) => !stage || r.stage === stage)
    .sort((a, b) => sortValue(a, sort.key).localeCompare(sortValue(b, sort.key)) * (sort.down ? -1 : 1));

  return (
    <>
      <div className="stages" role="group" aria-label="Show a stage">
        {(["", ...STAGES] as const).map((s) => (
          <button key={s} type="button" aria-pressed={s === stage} onClick={() => setStageFilter(s)}>
            <b>{found.filter((r) => !s || r.stage === s).length}</b> {s || "All"}
          </button>
        ))}
      </div>
      <section className="list">
        <div className="filters">
          <input type="search" placeholder="Search job or company" aria-label="Search job or company" value={query} onChange={(e) => setQuery(e.target.value)} />
          <select aria-label="CV used" value={cv} onChange={(e) => setCv(e.target.value)}>
            <option value="">Any CV</option>
            {cvNames.map((n) => <option key={n}>{n}</option>)}
          </select>
        </div>
        <div className="tablewrap"><div className="scroll">
          <table>
            <thead>
              <tr>
                {COLUMNS.map((c) => {
                  const on = c.key === sort.key;
                  return (
                    <th key={c.key} aria-sort={on ? (sort.down ? "descending" : "ascending") : undefined}>
                      <button type="button" onClick={() => setSort({ key: c.key, down: on ? !sort.down : newestFirst(c.key) })}>{c.label}{on && <small>{sort.down ? c.down : c.up}</small>}</button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {list.map((r) => (
                <tr key={r.id}>
                  <td><Link href={`/jobs/${r.id}`}>{r.title}</Link><small>{r.company}</small></td>
                  <td>
                    <div className="move">
                      <select
                        aria-label={`Stage for ${r.title}`}
                        value={r.stage}
                        onChange={(e) => {
                          const next = e.target.value as Stage;
                          start(async () => {
                            move({ id: r.id, stage: next });
                            await setStage(r.id, next);
                          });
                        }}
                      >
                        {STAGES.map((s) => <option key={s}>{s}</option>)}
                      </select>
                      <span>{nextDate(r, today)}</span>
                    </div>
                    <Progress stage={r.stage} />
                  </td>
                  <td>{r.cv || "None yet"}</td>
                  <td>{r.applied ? day(r.applied) : "Not yet"}</td>
                  <td>{day(r.updated)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!list.length && (
            <p className="none">
              No applications match these filters.{" "}
              <button type="button" className="text" onClick={() => { setStageFilter(""); setQuery(""); setCv(""); }}>Clear filters</button>
            </p>
          )}
        </div></div>
      </section>
    </>
  );
}
