"use client";

import Link from "next/link";
import { Fragment, useState, useTransition } from "react";
import { acceptLine, editLine, putLineBack, removeLine, shorten, startCv, tick } from "@/app/actions";
import { compose, leftOutOf, linesIn, placedLines, skillsIn } from "@/lib/cv";
import { changeSummary, compareItems, compareWords, lineChange } from "@/lib/diff";
import type { Change, Contact, Cv, CvEntry, Fact, Line, Plan, Template } from "@/lib/types";
import { Submit } from "./bits";
import { SavePdf } from "./save-pdf";

type Props = { jobId: string; cv: Cv; flags: Record<string, string[]>; facts: Fact[]; contact: Contact; templates: Template[]; folder: string; openQuestions: number };

export function CvEditor({ jobId, cv, flags, facts, contact, templates, folder, openQuestions }: Props) {
  const { plan, doc, choose, checking, failed } = useTicks(jobId, cv);
  const placed = placedLines(doc);
  const lines = placed.map((p) => p.line);
  const skillRows = new Set(placed.filter((p) => p.kind === "skills").map((p) => p.line.id));
  const flagged = lines.filter((l) => flags[l.id]);
  const [picked, setPicked] = useState(flagged[0]?.id ?? (plan ? "" : lines[0]?.id));
  const [pointed, setPointed] = useState<string[]>([]);
  const [rewriting, setRewriting] = useState(false);
  const [marking, setMarking] = useState(true);
  const line = lines.find((l) => l.id === picked);
  const templateName = templates.find((t) => t.id === cv.templateId)?.name ?? "";
  const summary = changeSummary(lines, templateName);

  const show = (l: Line, look: "plain" | "bullet" | "project") => (
    <button
      key={l.id} id={`line-${l.id}`} type="button" onClick={() => setPicked(l.id)} aria-pressed={l.id === picked}
      className={`line${look === "bullet" ? " bullet" : ""}${flags[l.id] ? " flag" : ""}${marking && lineChange(l) !== "same" ? " changed" : ""}${pointed.includes(l.id) ? " pointed" : ""}`}
    >
      {l.label && (look === "project" ? <i>{l.label} – </i> : <b>{l.label}: </b>)}{marking ? <NewWords line={l} list={skillRows.has(l.id)} /> : l.text}
    </button>
  );

  return (
    <div className="cols cv">
      <article className="sheet" aria-label="Your CV">
        <p className="name">{contact.name}</p>
        <p className="addr">{[contact.phone, contact.location].filter(Boolean).join(" ⋄ ")}<br />{contact.links.map((l) => l.label).join(" ⋄ ")}</p>
        {doc.sections.map((s) => {
          if (s.kind !== "entries") return s.lines.length > 0 && <section key={s.id}><h3>{s.title}</h3>{s.lines.map((l) => show(l, "plain"))}</section>;
          const shown = s.entries.filter((e) => e.lines.length || e.style === "simple");
          return shown.length > 0 && (
            <section key={s.id}>
              <h3>{s.title}</h3>
              {shown.map((e) => <div key={e.entryId}><Heading e={e} />{e.lines.map((l) => show(l, e.style === "project" ? "project" : "bullet"))}</div>)}
            </section>
          );
        })}
      </article>

      <aside className="side">
        <section className="card">
          <h2 className={cv.pages > 1 && !checking ? "bad" : ""} aria-live="polite">{checking ? "Checking the length" : cv.pages === 1 ? "Fits on one page" : `Runs to ${cv.pages} pages`}</h2>
          {plan && <p className="sub">{cv.pages > 1 && !checking ? "Untick a change, or shorten a line on the CV."
            : summary.count ? "Green words are new. Everything else is exactly as you wrote it."
            : `This is your original ${templateName} CV${leftOutOf(plan).length ? ", with lines left out" : ""}.`}</p>}
          {failed && <p className="bad" role="alert">That didn’t save. Check the app is still running, then try again.</p>}
          {flagged.length > 0 && <p className="bad"><b>{flagged.length} {flagged.length === 1 ? "line" : "lines"} to check</b></p>}
          <div className="row">
            {checking ? <button type="button" className="primary" disabled>{folder ? "Save PDF" : "Download PDF"}</button> : cv.pages > 1
              ? !plan && <form action={shorten.bind(null, jobId)}><Submit>Shorten to one page</Submit></form>
              : <SavePdf jobId={jobId} kind="cv" folder={folder} className="primary" anyway={flagged.length > 0} />}
            {!checking && cv.pages > 1 && <SavePdf jobId={jobId} kind="cv" folder={folder} className="plain" anyway />}
            <button type="button" className="plain" aria-expanded={rewriting} onClick={() => setRewriting(!rewriting)}>{plan ? "Start again" : "Rewrite"}</button>
          </div>
          {rewriting && (
            <form action={startCv.bind(null, jobId)} className="rewrite">
              <label>What should change?<textarea name="note" rows={3} placeholder="Optional. For example: more about data, less about mobile" /></label>
              <select name="templateId" aria-label="CV to start from" defaultValue={cv.templateId}>
                {templates.map((t) => <option key={t.id} value={t.id}>{t.name} CV</option>)}
              </select>
              <p className="sub">This replaces the whole CV, including your own edits.</p>
              <Submit className="plain">Write it again</Submit>
            </form>
          )}
          {!plan && <p>{summary.count && <b>{summary.count}</b>}{summary.rest}</p>}
          {summary.count && (
            <label className="tick"><input type="checkbox" checked={marking} onChange={(e) => setMarking(e.target.checked)} />Show changes on the CV</label>
          )}
        </section>
        {line && <LinePanel key={line.id + line.text} jobId={jobId} line={line} onClose={plan ? () => setPicked("") : undefined} list={skillRows.has(line.id)} problems={flags[line.id]} facts={facts} templateName={templateName} onNext={() => {
          const next = flagged.find((l) => l.id !== line.id);
          if (next) setPicked(next.id);
        }} />}
        {plan && <Suggestions plan={plan} templateName={templateName} choose={choose} point={setPointed} />}
        {plan && <LeftOut jobId={jobId} plan={plan} />}
        {plan && plan.gaps.length > 0 && (
          <section className="card">
            <h2>Gaps</h2>
            <ul className="gaps">{plan.gaps.map((g) => <li key={g}>{g}</li>)}</ul>
            <p className="sub">These aren’t on your CV.{openQuestions > 0 && <> {openQuestions === 1 ? "1 question" : `${openQuestions} questions`} on the Fit page could help fill them. <Link href={`/jobs/${jobId}?tab=fit`}>{openQuestions === 1 ? "Answer it" : "Answer them"}</Link></>}</p>
          </section>
        )}
        {!plan && cv.leftOut.length > 0 && (
          <details className="card more">
            <summary>See {cv.leftOut.length} {cv.leftOut.length === 1 ? "line" : "lines"} left out</summary>
            <ul>{cv.leftOut.map((t) => <li key={t}>{t}</li>)}</ul>
          </details>
        )}
      </aside>
    </div>
  );
}

/** Ticks show on the CV at once, from wording that is already written. The app then saves them and checks the length. */
function useTicks(jobId: string, cv: Cv) {
  const saved = cv.plan;
  const [waiting, setWaiting] = useState<{ on: string[]; freed: string[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [checking, start] = useTransition();
  const plan: Plan | null = saved && waiting && checking ? {
    ...saved,
    changes: saved.changes.map((c) => ({ ...c, on: waiting.on.includes(c.id) })),
    own: Object.fromEntries(Object.entries(saved.own).filter(([id]) => !waiting.freed.includes(id))),
  } : saved;
  const choose = (change: Change, on: boolean, freed: string[] = []) => {
    const next = plan!.changes.filter((c) => (c.id === change.id ? on : c.on)).map((c) => c.id);
    setWaiting({ on: next, freed });
    setFailed(false);
    start(async () => {
      try {
        await tick(jobId, next, freed);
        setFailed(false);
      } catch {
        setFailed(true);
      }
    });
  };
  return { plan, doc: plan ? compose(plan) : cv.doc, choose, checking, failed };
}

function Suggestions({ plan, templateName, choose, point }: {
  plan: Plan; templateName: string; choose: (c: Change, on: boolean, freed?: string[]) => void; point: (ids: string[]) => void;
}) {
  if (!plan.changes.length) return <section className="card"><h2>Suggested changes</h2><p>None. Your {templateName} CV already shows what this job asks for, as far as your profile can.</p></section>;
  return (
    <section className="card">
      <h2>Suggested changes</h2>
      <ul className="picks">
        {plan.changes.map((c) => {
          const mine = linesIn(c).filter((id) => plan.own[id]?.text || plan.own[id]?.removed);
          return (
            <li key={c.id} onMouseEnter={() => point(linesIn(c))} onMouseLeave={() => point([])} onFocus={() => point(linesIn(c))} onBlur={() => point([])}>
              <input type="checkbox" id={c.id} checked={c.on} disabled={mine.length > 0} onChange={(e) => {
                choose(c, e.target.checked);
                showLine(linesIn(c));
              }} aria-describedby={`${c.id}-say`} />
              <label htmlFor={c.id}>{c.need}</label>
              <div id={`${c.id}-say`}>
                <p>{c.say}</p>
                <p className="sub">{c.where}</p>
                {mine.length > 0 && <p>You changed this line yourself, so your wording stays. <button type="button" className="text" onClick={() => choose(c, true, mine)}>Use the suggestion</button></p>}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Brings a changed line into view, when the CV sits beside the list and not above it. */
function showLine(ids: string[]) {
  if (!matchMedia("(min-width: 1141px)").matches) return;
  requestAnimationFrame(() => ids.map((id) => document.getElementById(`line-${id}`)).find((l) => l)?.scrollIntoView({ block: "nearest" }));
}

function LeftOut({ jobId, plan }: { jobId: string; plan: Plan }) {
  const [pending, start] = useTransition();
  const out = leftOutOf(plan);
  if (!out.length) return null;
  return (
    <section className="card">
      <h2>Left out</h2>
      <ul className="gaps">
        {out.map((l) => (
          <li key={l.id}>
            {l.text} {plan.own[l.id]?.removed && <button type="button" className="text" disabled={pending} onClick={() => start(() => putLineBack(jobId, l.id))}>Put it back</button>}
          </li>
        ))}
      </ul>
    </section>
  );
}

const compare = (line: Line, list: boolean) => (list ? compareItems(skillsIn(line.was!), skillsIn(line.text)) : compareWords(line.was!, line.text));

function NewWords({ line, list }: { line: Line; list: boolean }) {
  const change = lineChange(line);
  if (change === "same") return line.text;
  if (change === "new") return <ins>{line.text}</ins>;
  return compare(line, list).after.map((p, i) => <Fragment key={i}>{i > 0 && " "}{p.changed ? <ins>{p.text}</ins> : p.text}</Fragment>);
}

function Before({ line, list, templateName }: { line: Line; list: boolean; templateName: string }) {
  const change = lineChange(line);
  if (change === "new") return <p>New line. It isn’t on your {templateName} CV.</p>;
  if (change === "same") return <p>Same as on your {templateName} CV.</p>;
  return (
    <div>
      <h3>Before</h3>
      <p className="old">
        {compare(line, list).before.map((p, i) => <Fragment key={i}>{i > 0 && " "}{p.changed ? <del>{p.text}</del> : p.text}</Fragment>)}
      </p>
    </div>
  );
}

function Heading({ e }: { e: CvEntry }) {
  const right = e.links.map((l) => l.label).join(" | ") || e.right;
  if (e.style === "education") return <p className="role"><span><b>{e.org}</b> – {e.title}</span><span>{e.dates}</span></p>;
  if (e.style === "simple") return <p className="role"><span><b>{e.title}</b>, {e.org}</span><span>{e.dates}</span></p>;
  if (e.style === "project") return <p className="role"><b>{e.title}</b><i>{right}</i></p>;
  return <><p className="role"><b>{e.title}</b><span>{e.dates}</span></p><p className="role org"><span>{e.org}</span><i>{e.location}</i></p></>;
}

function LinePanel({ jobId, line, list, problems, facts, templateName, onNext, onClose }: {
  jobId: string; line: Line; list: boolean; problems?: string[]; facts: Fact[]; templateName: string; onNext: () => void; onClose?: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(onClose && !problems ? line.text : null);
  const [error, setError] = useState("");
  const done = onClose ?? (() => setDraft(null));
  const [pending, start] = useTransition();
  const cited = line.facts.map((id) => facts.find((f) => f.id === id)).filter((f) => f !== undefined);
  const act = (work: () => Promise<void>, after?: () => void) =>
    start(async () => {
      setError("");
      try {
        await work();
        after?.();
      } catch {
        setError("That didn’t save. Check the app is still running, then try again.");
      }
    });

  return (
    <section className="card" aria-live="polite">
      <h2>{problems ? "Why this is flagged" : onClose ? "Edit this line" : "The line you picked"}</h2>
      {problems?.map((p) => <p key={p}>{p}</p>)}
      {line.accepted && <p className="sub">You said this line is right.</p>}
      <Before line={line} list={list} templateName={templateName} />
      {draft === null ? (
        <div className="row">
          <button type="button" className="plain" onClick={() => setDraft(line.text)}>Edit line</button>
          {problems && <button type="button" className="plain" disabled={pending} onClick={() => act(() => acceptLine(jobId, line.id), onNext)}>It’s right</button>}
          <button type="button" className="text" disabled={pending} onClick={() => act(() => removeLine(jobId, line.id))}>Remove</button>
        </div>
      ) : (
        <>
          <label>{onClose ? "Wording" : "New wording"}<textarea rows={6} value={draft} onChange={(e) => setDraft(e.target.value)} /></label>
          <div className="row">
            <button type="button" className="primary" disabled={pending || !draft.trim()} onClick={() => act(() => editLine(jobId, line.id, draft), done)}>
              {pending ? "Saving" : "Save line"}
            </button>
            <button type="button" className="text" onClick={done}>Cancel</button>
            {onClose && line.own && <button type="button" className="text" disabled={pending} onClick={() => act(() => putLineBack(jobId, line.id), done)}>Undo my edit</button>}
            {onClose && <button type="button" className="text" disabled={pending} onClick={() => act(() => removeLine(jobId, line.id), done)}>Remove</button>}
          </div>
        </>
      )}
      {error && <p className="bad" role="alert">{error}</p>}
      {cited.length > 0 && (
        <details className="more" open={!!problems || cited.some((f) => !f.confirmed)}>
          <summary>See the {cited.length === 1 ? "profile fact" : `${cited.length} profile facts`} behind this line</summary>
          <ul className="evidence">
            {cited.map((f) => (
              <li key={f.id} className={f.confirmed ? "" : "bad"}>
                {f.text}{!f.confirmed && <> <Link href={`/profile#${f.id}`}>Confirm it</Link></>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
