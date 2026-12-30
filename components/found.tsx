"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { addFound, checkIfDue, closeFound, dismissFound, readNow, restoreFound, showHidden, undoFound } from "@/app/actions";
import { day, shortDay } from "@/lib/dates";
import type { Card, HiddenJob } from "@/lib/find";
import { Needs, Ratings } from "./ratings";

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

const Outside = ({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) =>
  <a href={href} className={className} target="_blank" rel="noreferrer">{children}</a>;

type Act = { add: (job: Card) => void; dismiss: (job: Card) => void; close: (job: Card) => void; read: (job: Card) => void; pending: boolean };

const Warnings = ({ job }: { job: Card }) => job.warnings.map((w) => (
  <div className="warn" key={w.say}>
    <b>Check first:</b> {w.say}
    {w.quote && <small>The posting says: “{w.quote}”</small>}
    {w.link && <small><Outside href={w.link}>Where this comes from</Outside></small>}
  </div>
));

/** What to say about Claude's reading, and the button that asks for one. */
function Reading({ job, read, pending }: { job: Card } & Act) {
  const ask = (label: string) => <button type="button" className="text" disabled={pending} onClick={() => read(job)}>{label}</button>;
  if (job.asked) return <span role="status">Claude is reading it</span>;
  return (
    <>
      {job.askError && <span role="alert">{job.askError}</span>}
      {!job.read ? <>{!job.askError && <span>Profile not read yet</span>}{ask("Read this one")}</>
        : job.read.old ? <><span>Your profile has changed since this was read</span>{ask("Read it again")}</>
        : job.rating.profile === null && <span>The posting says too little to rate your profile</span>}
    </>
  );
}

/** With `short`, only what's needed to decide whether to look closer. */
function FoundCard({ job, short = false, ...act }: { job: Card; short?: boolean } & Act) {
  const { add, dismiss, close, pending } = act;
  const closes = job.closes ? day(job.closes) : "Not stated";
  return (
    <article className="found">
      <div>
        <div>
          <h3>{job.title}</h3>
          <p className="sub">{short ? job.company : [job.company, job.favourite && "on your company list", job.when].filter(Boolean).join(", ")}</p>
        </div>
        {short && <ul className="facts"><li>{job.place}</li>{job.closes && <li>Closes {shortDay(job.closes)}</li>}</ul>}
        {!short && (
          <dl>
            <div><dt>Place</dt><dd>{job.place}</dd></div>
            <div><dt>Kind</dt><dd>{job.kind}</dd></div>
            <div><dt>Pay</dt><dd>{job.pay}</dd></div>
            <div><dt>Closes</dt><dd>{closes}</dd></div>
          </dl>
        )}
        {job.read && <p>{job.read.say}</p>}
        {(job.note || (!short && job.sponsor)) && <p>{job.note} {!short && <span className="sub">{job.sponsor}</span>}</p>}
        <Warnings job={job} />
        {!short && job.read && job.read.wants.length > 0 && <details className="more"><summary>What they want</summary><Needs wants={job.read.wants} /></details>}
        <div className="row">
          <button type="button" className="primary" disabled={pending} onClick={() => add(job)}>Add</button>
          <button type="button" className="plain" disabled={pending} onClick={() => dismiss(job)}>Not interested</button>
          <Outside href={job.url} className="text">Open the posting</Outside>
          {!short && <button type="button" className="text" disabled={pending} onClick={() => close(job)}>It’s closed</button>}
        </div>
      </div>
      <Ratings rating={job.rating}><Reading job={job} {...act} /></Ratings>
    </article>
  );
}

function FoundRow({ job, ...act }: { job: Card } & Act) {
  const { add, dismiss, close, read, pending } = act;
  const { profile, preferences, label } = job.rating;
  return (
    <li>
      <div>
        <Outside href={job.url}>{job.title}</Outside>
        <small>{[job.company, job.favourite && "on your company list", job.place, job.closes ? `closes ${shortDay(job.closes)}` : "no closing date"].filter(Boolean).join(", ")}</small>
        {job.read && <small>{job.read.say}</small>}
        {job.warnings.length > 0 && <small className="bad">Check first: {job.warnings.map((w) => w.say).join(" ")}</small>}
        {job.note && <small>{job.note}</small>}
        {job.askError && <small className="bad" role="alert">{job.askError}</small>}
      </div>
      <span className="score">
        {label && <b>{label}</b>}
        {profile !== null && <span>Profile {profile}</span>}
        {preferences !== null && <span>Preferences {preferences}</span>}
        {job.asked && <span role="status">Claude is reading it</span>}
      </span>
      <div className="row">
        {(!job.read || job.read.old) && !job.asked && <button type="button" className="text" disabled={pending} onClick={() => read(job)}>{job.read ? "Read it again" : "Read this one"}</button>}
        <button type="button" className="text" disabled={pending} onClick={() => close(job)}>It’s closed</button>
        <button type="button" className="text" disabled={pending} onClick={() => dismiss(job)}>Not interested</button>
        <button type="button" className="plain" disabled={pending} onClick={() => add(job)}>Add</button>
      </div>
    </li>
  );
}

type List = "worth" | "rest";
/** A job he has just dealt with. Its line stays where the job was until he leaves the page. */
type Done = { job: Card; list: List; at: number; how: "added" | "dismissed" | "closed" | "moved"; jobId: string };
const MORE = 25;

/** A job he asked Claude to read. It stays where it was, whatever its rating, until he leaves the page. */
type Kept = { job: Card; list: List; at: number };
const isDecided = (x: Done | Kept): x is Done => "how" in x;

/** Adding, dismissing and closing jobs, each with Undo. `all` is every job the page has. */
function useDeciding(all: Card[]) {
  const [done, setDone] = useState<Done[]>([]);
  const [kept, setKept] = useState<Kept[]>([]);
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
    const staying = kept.filter((k) => !finished.has(k.job.id));
    const items: (Card | Done)[] = jobs.filter((j) => !finished.has(j.id) && !staying.some((k) => k.job.id === j.id));
    const back = [...done, ...staying].filter((x) => x.list === list).sort((a, b) => a.at - b.at);
    for (const x of back) items.splice(Math.min(x.at, items.length), 0, isDecided(x) ? x : all.find((j) => j.id === x.job.id) ?? { ...x, how: "moved", jobId: "" });
    return items.map((item, i) => ("how" in item ? line(item) : show(item, i)));
  };
  const undoLine = (d: Done) => d.how === "moved" ? (
    <>
      <span role="status"><b>{d.job.title}</b> didn’t rate highly enough for this list.</span>
      <Link className="text" href="/find">Go to Find jobs</Link>
    </>
  ) : (
    <>
      <span role="status">{d.how === "added" ? <>Added <b>{d.job.title}</b> to Applications.</> : <><b>{d.job.title}</b> {d.how === "closed" ? "is marked as closed." : "won’t show again."}</>}</span>
      <span className="row">
        {d.jobId && <Link className="text" href={`/jobs/${d.jobId}`}>Open it</Link>}
        <button type="button" className="text" disabled={pending} onClick={() => undo(d)}>Undo</button>
      </span>
    </>
  );
  const acts = (list: List, at: number): Act => ({ add: (j) => finish(j, list, at, "added"), dismiss: (j) => finish(j, list, at, "dismissed"), close: (j) => finish(j, list, at, "closed"), read: (job) => { setKept((k) => [...k.filter((x) => x.job.id !== job.id), { job, list, at }]); act(() => readNow(job.id)); }, pending });
  const isDone = (job: Card) => done.some((d) => d.job.id === job.id);
  const isKept = (job: Card) => kept.some((k) => k.job.id === job.id);
  return { act, acts, withDone, undoLine, pending, isDone, isKept, any: (list: List) => [...done, ...kept].some((d) => d.list === list), problem: failed && <p className="notice" role="alert">That didn’t save. Try again.</p> };
}

const MOST_ON_HOME = 3;
/** The best few on Home. Dealing with one brings up the next. */
export function TopJobs({ jobs }: { jobs: Card[] }) {
  const { acts, withDone, undoLine, isDone, isKept, problem } = useDeciding(jobs);
  const next = jobs.filter((j) => !isDone(j)).slice(0, MOST_ON_HOME);
  return (
    <>
      {problem}
      {withDone([...next, ...jobs.filter((j) => isKept(j) && !next.includes(j))], "worth",
        (job, i) => <FoundCard key={job.id} job={job} short {...acts("worth", i)} />, (d) => <div className="undo" key={d.job.id}>{undoLine(d)}</div>)}
    </>
  );
}

export function FoundLists({ worth, rest, hidden, problems, heading }: {
  worth: Card[]; rest: Card[]; hidden: HiddenJob[]; problems: { name: string; error: string }[]; heading?: string;
}) {
  const { act, acts, withDone, undoLine, pending, any, problem } = useDeciding([...worth, ...rest]);
  const [open, setOpen] = useState<"rest" | "hidden" | "problems">("rest");
  const [shown, setShown] = useState(MORE);
  const tabs = [["rest", "Everything else", rest.length], ["hidden", "Hidden", hidden.length], ["problems", "Couldn’t check", problems.length]] as const;

  return (
    <>
      {problem}
      {(worth.length > 0 || any("worth")) && (
        <section className="list">
          {heading && <h2>{heading}</h2>}
          {withDone(worth, "worth", (job, i) => <FoundCard key={job.id} job={job} {...acts("worth", i)} />, (d) => <div className="undo" key={d.job.id}>{undoLine(d)}</div>)}
        </section>
      )}
      <section className="list">
        <div className="lists" role="group" aria-label="Other jobs">
          {tabs.map(([id, label, n]) => <button type="button" key={id} aria-pressed={open === id} onClick={() => setOpen(id)}>{label} ({n})</button>)}
        </div>
        {open === "rest" && (rest.length || any("rest") ? (
          <ul className="rows jobs">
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
