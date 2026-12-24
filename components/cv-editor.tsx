"use client";

import Link from "next/link";
import { Fragment, useState, useTransition } from "react";
import { acceptLine, editLine, removeLine, shorten, startCv } from "@/app/actions";
import { placedLines } from "@/lib/cv";
import { changeSummary, compareWords, lineChange } from "@/lib/diff";
import type { Contact, Cv, CvEntry, Fact, Line, Template } from "@/lib/types";
import { Submit } from "./bits";
import { SavePdf } from "./save-pdf";

type Props = { jobId: string; cv: Cv; flags: Record<string, string[]>; facts: Fact[]; contact: Contact; templates: Template[]; folder: string };

export function CvEditor({ jobId, cv, flags, facts, contact, templates, folder }: Props) {
  const lines = placedLines(cv.doc).map((p) => p.line);
  const flagged = lines.filter((l) => flags[l.id]);
  const [picked, setPicked] = useState(flagged[0]?.id ?? lines[0]?.id);
  const [rewriting, setRewriting] = useState(false);
  const [marking, setMarking] = useState(true);
  const line = lines.find((l) => l.id === picked);
  const templateName = templates.find((t) => t.id === cv.templateId)?.name ?? "";
  const summary = changeSummary(lines, templateName);

  const show = (l: Line, look: "plain" | "bullet" | "project") => (
    <button
      key={l.id} type="button" onClick={() => setPicked(l.id)} aria-pressed={l.id === picked}
      className={`line${look === "bullet" ? " bullet" : ""}${flags[l.id] ? " flag" : ""}${marking && lineChange(l) !== "same" ? " changed" : ""}`}
    >
      {l.label && (look === "project" ? <i>{l.label} – </i> : <b>{l.label}: </b>)}{marking ? <NewWords line={l} /> : l.text}
    </button>
  );

  return (
    <div className="cv">
      <article className="sheet" aria-label="Your CV">
        <p className="name">{contact.name}</p>
        <p className="addr">{[contact.phone, contact.location].filter(Boolean).join(" ⋄ ")}<br />{contact.links.map((l) => l.label).join(" ⋄ ")}</p>
        {cv.doc.sections.map((s) => {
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
        <section>
          <p className="state">
            {cv.pages === 1 ? "Fits on one page." : <strong className="bad">Runs to {cv.pages} pages.</strong>}{" "}
            {flagged.length > 0 && <strong className="bad">{flagged.length} {flagged.length === 1 ? "line" : "lines"} to check.</strong>}
          </p>
          <div className="row">
            {cv.pages > 1
              ? <form action={shorten.bind(null, jobId)}><Submit>Shorten to one page</Submit></form>
              : <SavePdf jobId={jobId} kind="cv" folder={folder} className="primary" anyway={flagged.length > 0} />}
            {cv.pages > 1 && <SavePdf jobId={jobId} kind="cv" folder={folder} className="plain" anyway />}
            <button type="button" className="plain" aria-expanded={rewriting} onClick={() => setRewriting(!rewriting)}>Rewrite</button>
          </div>
          {rewriting && (
            <form action={startCv.bind(null, jobId)} className="rewrite">
              <label>What should change?<textarea name="note" rows={3} placeholder="Optional. For example: more about data, less about mobile" /></label>
              <select className="plain" name="templateId" aria-label="CV to start from" defaultValue={cv.templateId}>
                {templates.map((t) => <option key={t.id} value={t.id}>{t.name} CV</option>)}
              </select>
              <p className="sub">This replaces the whole CV, including your own edits.</p>
              <Submit className="plain">Write it again</Submit>
            </form>
          )}
          <p className="changes">{summary.count && <b>{summary.count}</b>}{summary.rest}</p>
          {summary.count && (
            <label className="tick"><input type="checkbox" checked={marking} onChange={(e) => setMarking(e.target.checked)} />Show changes on the CV</label>
          )}
        </section>
        {line && <LinePanel key={line.id + line.text} jobId={jobId} line={line} problems={flags[line.id]} facts={facts} templateName={templateName} onNext={() => {
          const next = flagged.find((l) => l.id !== line.id);
          if (next) setPicked(next.id);
        }} />}
        {cv.leftOut.length > 0 && (
          <section>
            <details className="more">
              <summary>See {cv.leftOut.length} {cv.leftOut.length === 1 ? "line" : "lines"} left out</summary>
              <ul>{cv.leftOut.map((t) => <li key={t}>{t}</li>)}</ul>
            </details>
          </section>
        )}
      </aside>
    </div>
  );
}

function NewWords({ line }: { line: Line }) {
  const change = lineChange(line);
  if (change === "same") return line.text;
  if (change === "new") return <ins>{line.text}</ins>;
  return compareWords(line.was!, line.text).after.map((p, i) => <Fragment key={i}>{i > 0 && " "}{p.changed ? <ins>{p.text}</ins> : p.text}</Fragment>);
}

function Before({ line, templateName }: { line: Line; templateName: string }) {
  const change = lineChange(line);
  if (change === "new") return <p>New line. It isn’t on your {templateName} CV.</p>;
  if (change === "same") return <p>Same as on your {templateName} CV.</p>;
  return (
    <>
      <h2>Before</h2>
      <p className="old">
        {compareWords(line.was!, line.text).before.map((p, i) => <Fragment key={i}>{i > 0 && " "}{p.changed ? <del>{p.text}</del> : p.text}</Fragment>)}
      </p>
    </>
  );
}

function Heading({ e }: { e: CvEntry }) {
  const right = e.links.map((l) => l.label).join(" | ") || e.right;
  if (e.style === "education") return <p className="role"><span><b>{e.org}</b> – {e.title}</span><span>{e.dates}</span></p>;
  if (e.style === "simple") return <p className="role"><span><b>{e.title}</b>, {e.org}</span><span>{e.dates}</span></p>;
  if (e.style === "project") return <p className="role"><b>{e.title}</b><i>{right}</i></p>;
  return <><p className="role"><b>{e.title}</b><span>{e.dates}</span></p><p className="role org"><span>{e.org}</span><i>{e.location}</i></p></>;
}

function LinePanel({ jobId, line, problems, facts, templateName, onNext }: {
  jobId: string; line: Line; problems?: string[]; facts: Fact[]; templateName: string; onNext: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState("");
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
    <section aria-live="polite">
      {problems && <h2>Why this is flagged</h2>}
      {problems?.map((p) => <p key={p}>{p}</p>)}
      {line.accepted && <p className="sub">You said this line is right.</p>}
      <Before line={line} templateName={templateName} />
      {draft === null ? (
        <div className="row">
          <button type="button" className="plain" onClick={() => setDraft(line.text)}>Edit line</button>
          {problems && <button type="button" className="plain" disabled={pending} onClick={() => act(() => acceptLine(jobId, line.id), onNext)}>It’s right</button>}
          <button type="button" className="text" disabled={pending} onClick={() => act(() => removeLine(jobId, line.id))}>Remove</button>
        </div>
      ) : (
        <div className="rewrite">
          <label>New wording<textarea rows={6} value={draft} onChange={(e) => setDraft(e.target.value)} /></label>
          <div className="row">
            <button type="button" className="primary" disabled={pending || !draft.trim()} onClick={() => act(() => editLine(jobId, line.id, draft), () => setDraft(null))}>
              {pending ? "Saving" : "Save line"}
            </button>
            <button type="button" className="text" onClick={() => setDraft(null)}>Cancel</button>
          </div>
        </div>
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
