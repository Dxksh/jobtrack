"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { addFound, checkIfDue, closeFound, dismissFound, restoreFound, showHidden, undoFound } from "@/app/actions";
import { day, shortDay } from "@/lib/dates";
import type { Card, HiddenJob } from "@/lib/find";

/** Starts the day's check once the page is open, so opening it is never slowed down. */
export function StartCheck() {
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void checkIfDue();
  }, []);
  return null;
}

const AROUND = 2 * Math.PI * 33;
function Ring({ score }: { score: number }) {
  return (
    <div className="ring">
      <svg aria-hidden="true" width="76" height="76" viewBox="0 0 76 76">
        <circle cx="38" cy="38" r="33" />
        <circle cx="38" cy="38" r="33" strokeDasharray={`${(AROUND * score) / 100} ${AROUND}`} transform="rotate(-90 38 38)" />
      </svg>
      <b>{score}</b>
    </div>
  );
}

const Outside = ({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) =>
  <a href={href} className={className} target="_blank" rel="noreferrer">{children}</a>;

type Act = { add: (job: Card) => void; dismiss: (job: Card) => void; close: (job: Card) => void; pending: boolean };

function FoundCard({ job, add, dismiss, close, pending }: { job: Card } & Act) {
  return (
    <article className="found">
      <div>
        <div><h3>{job.title}</h3><p className="sub">{[job.company, job.favourite && "on your company list", job.when].filter(Boolean).join(", ")}</p></div>
        <dl>
          <div><dt>Place</dt><dd>{job.place}</dd></div>
          <div><dt>Kind</dt><dd>{job.kind}</dd></div>
          <div><dt>Pay</dt><dd>{job.pay}</dd></div>
          <div><dt>Closes</dt><dd>{job.closes ? day(job.closes) : "Not stated"}</dd></div>
        </dl>
        {(job.note || job.sponsor) && <p>{job.note} <span className="sub">{job.sponsor}</span></p>}
        {job.warnings.map((w) => (
          <div className="warn" key={w.say}>
            <b>Check first:</b> {w.say}
            {w.quote && <small>The posting says: “{w.quote}”</small>}
            {w.link && <small><Outside href={w.link}>Where this comes from</Outside></small>}
          </div>
        ))}
        <div className="row">
          <button type="button" className="primary" disabled={pending} onClick={() => add(job)}>Add</button>
          <button type="button" className="plain" disabled={pending} onClick={() => dismiss(job)}>Not interested</button>
          <Outside href={job.url} className="text">Open the posting</Outside>
          <button type="button" className="text" disabled={pending} onClick={() => close(job)}>It’s closed</button>
        </div>
      </div>
      <div className="ratings">
        {job.score !== null && <><Ring score={job.score} /><span>Preferences</span></>}
        <span>Profile not read yet</span>
      </div>
    </article>
  );
}

function FoundRow({ job, add, dismiss, close, pending }: { job: Card } & Act) {
  return (
    <li>
      <div>
        <Outside href={job.url}>{job.title}</Outside>
        <small>{[job.company, job.favourite && "on your company list", job.place, job.closes ? `closes ${shortDay(job.closes)}` : "no closing date"].filter(Boolean).join(", ")}</small>
        {job.warnings.length > 0 && <small className="bad">Check first: {job.warnings.map((w) => w.say).join(" ")}</small>}
        {job.note && <small>{job.note}</small>}
      </div>
      <span className="score">{job.score !== null && `Preferences ${job.score}`}</span>
      <div className="row">
        <button type="button" className="text" disabled={pending} onClick={() => close(job)}>It’s closed</button>
        <button type="button" className="text" disabled={pending} onClick={() => dismiss(job)}>Not interested</button>
        <button type="button" className="plain" disabled={pending} onClick={() => add(job)}>Add</button>
      </div>
    </li>
  );
}

type List = "worth" | "rest";
/** A job he has just dealt with. Its line stays where the job was until he leaves the page. */
type Done = { job: Card; list: List; at: number; how: "added" | "dismissed" | "closed"; jobId: string };
const MORE = 25;

export function FoundLists({ worth, rest, hidden, problems, heading }: {
  worth: Card[]; rest: Card[]; hidden: HiddenJob[]; problems: { name: string; error: string }[]; heading?: string;
}) {
  const [done, setDone] = useState<Done[]>([]);
  const [open, setOpen] = useState<"rest" | "hidden" | "problems">("rest");
  const [shown, setShown] = useState(MORE);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  const act = (work: () => Promise<void>) => start(async () => {
    setFailed(false);
    try {
      await work();
    } catch {
      setFailed(true);
    }
  });
  const finish = (job: Card, list: List, at: number, how: Done["how"]) => act(async () => {
    const jobId = how === "added" ? await addFound(job.id) : "";
    if (how === "dismissed") await dismissFound(job.id);
    if (how === "closed") await closeFound(job.id);
    setDone((d) => [...d.filter((x) => x.job.id !== job.id), { job, list, at, how, jobId }]);
  });
  const undo = (d: Done) => act(async () => {
    await (d.how === "added" ? undoFound(d.job.id) : restoreFound(d.job.id));
    setDone((list) => list.filter((x) => x !== d));
  });

  /** The jobs still to deal with, with a line put back where each finished one was. */
  const withDone = (jobs: Card[], list: List, show: (job: Card, at: number) => React.ReactNode, line: (d: Done) => React.ReactNode) => {
    const finished = new Set(done.map((d) => d.job.id));
    const items: (Card | Done)[] = jobs.filter((j) => !finished.has(j.id));
    for (const d of done.filter((x) => x.list === list).sort((a, b) => a.at - b.at)) items.splice(Math.min(d.at, items.length), 0, d);
    return items.map((item, i) => ("how" in item ? line(item) : show(item, i)));
  };
  const undoLine = (d: Done) => (
    <>
      <span role="status">{d.how === "added" ? <>Added <b>{d.job.title}</b> to Applications.</> : <><b>{d.job.title}</b> {d.how === "closed" ? "is marked as closed." : "won’t show again."}</>}</span>
      <span className="row">
        {d.jobId && <Link className="text" href={`/jobs/${d.jobId}`}>Open it</Link>}
        <button type="button" className="text" disabled={pending} onClick={() => undo(d)}>Undo</button>
      </span>
    </>
  );
  const acts = (list: List, at: number): Act => ({ add: (j) => finish(j, list, at, "added"), dismiss: (j) => finish(j, list, at, "dismissed"), close: (j) => finish(j, list, at, "closed"), pending });
  const tabs = [["rest", "Everything else", rest.length], ["hidden", "Hidden", hidden.length], ["problems", "Couldn’t check", problems.length]] as const;

  return (
    <>
      {failed && <p className="notice" role="alert">That didn’t save. Try again.</p>}
      {(worth.length > 0 || done.some((d) => d.list === "worth")) && (
        <section className="list">
          {heading && <h2>{heading}</h2>}
          {withDone(worth, "worth", (job, i) => <FoundCard key={job.id} job={job} {...acts("worth", i)} />, (d) => <div className="undo" key={d.job.id}>{undoLine(d)}</div>)}
        </section>
      )}
      <section className="list">
        <div className="lists" role="group" aria-label="Other jobs">
          {tabs.map(([id, label, n]) => <button type="button" key={id} aria-pressed={open === id} onClick={() => setOpen(id)}>{label} ({n})</button>)}
        </div>
        {open === "rest" && (rest.length || done.some((d) => d.list === "rest") ? (
          <ul className="rows">
            {withDone(rest.slice(0, shown), "rest", (job, i) => <FoundRow key={job.id} job={job} {...acts("rest", i)} />, (d) => <li className="undo" key={d.job.id}>{undoLine(d)}</li>)}
          </ul>
        ) : <p className="card sub">Nothing else right now.</p>)}
        {open === "rest" && rest.length > shown && <div><button type="button" className="plain" onClick={() => setShown(shown + MORE)}>Show {Math.min(MORE, rest.length - shown)} more</button></div>}
        {open === "hidden" && (hidden.length ? (
          <ul className="rows">
            {hidden.map((j) => (
              <li key={j.id}>
                <div>
                  <Outside href={j.url}>{j.title}</Outside>
                  <small>{[j.company, j.place].filter(Boolean).join(", ")}</small>
                  <small>{j.say}: “{j.quote}”</small>
                </div>
                <button type="button" className="plain" disabled={pending} onClick={() => act(() => showHidden(j.id))}>Show anyway</button>
              </li>
            ))}
          </ul>
        ) : <p className="card sub">Nothing is hidden. Jobs you can’t have, such as ones only for British nationals, go here with the reason.</p>)}
        {open === "problems" && (problems.length ? (
          <ul className="rows">{[...Map.groupBy(problems, (p) => p.error)].map(([error, all]) => <li key={error}><div><b>{all.map((p) => p.name).join(", ")}</b><small>{error}</small></div></li>)}</ul>
        ) : <p className="card sub">Everything was checked.</p>)}
      </section>
    </>
  );
}
