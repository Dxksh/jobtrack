"use client";

import { useState, useTransition } from "react";
import { acceptReply, askQuestion, cutReply, deleteReply, editReply, keepReply, rewriteReply } from "@/app/actions";
import { addNotes, lengthNote, overBy } from "@/lib/replies";
import type { Answer, Fact, Reply } from "@/lib/types";
import { ConfirmButton, Submit } from "./bits";
import { Copy } from "./copy";

export function AskQuestion({ jobId }: { jobId: string }) {
  return (
    <form action={askQuestion.bind(null, jobId)} className="card">
      <h2>Add a question</h2>
      <label>Question<textarea name="question" rows={3} required placeholder="Paste it from the application form" /></label>
      <div className="limit">
        <label>Limit, if there is one<input type="number" name="limit" min={1} /></label>
        <select name="unit" aria-label="Limit in"><option>words</option><option>characters</option></select>
      </div>
      <label>Your notes<textarea name="notes" rows={2} placeholder="Optional. An example to use, or how you feel about it" /></label>
      <Submit>Write my answer</Submit>
    </form>
  );
}

export function Questions({ replies, facts, answers }: { replies: { reply: Reply; problems: string[] }[]; facts: Fact[]; answers: Answer[] }) {
  if (!replies.length) return <p className="card sub">None yet. Paste a question from the form, and Claude answers it from your profile.</p>;
  return (
    <ul className="qas">
      {replies.map(({ reply, problems }, i) => (
        <Row key={reply.id} r={reply} problems={problems} startOpen={i === 0} facts={facts}
          kept={answers.some((a) => a.question === reply.question && a.answer === reply.text)} />
      ))}
    </ul>
  );
}

function Row({ r, problems, startOpen, facts, kept }: { r: Reply; problems: string[]; startOpen: boolean; facts: Fact[]; kept: boolean }) {
  const [open, setOpen] = useState(startOpen);
  const state = r.writing ? "Being written" : r.error && !r.text ? "Not written" : problems.length ? "To check" : lengthNote(r);
  const bad = !r.writing && (!!r.error || problems.length > 0 || overBy(r) > 0);
  return (
    <li>
      <button type="button" className="q" aria-expanded={open} onClick={() => setOpen(!open)}><b>{r.question}</b><span className={bad ? "bad" : ""}>{state}</span></button>
      {open && (r.writing
        ? <p className="reply sub" role="status">Claude is writing this. It takes about 10 to 20 seconds.</p>
        : <Written key={r.text + r.error} r={r} problems={problems} facts={facts} kept={kept} />)}
    </li>
  );
}

function Written({ r, problems, facts, kept }: { r: Reply; problems: string[]; facts: Fact[]; kept: boolean }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [notes, setNotes] = useState<string | null>(null);
  const [said, setSaid] = useState<string[]>([]);
  const [pending, start] = useTransition();
  const cited = facts.filter((f) => r.facts.includes(f.id));
  const remove = <ConfirmButton label="Delete" confirm="Delete this answer" action={deleteReply.bind(null, r.id)} />;

  const error = r.error && (
    <div className="notice" role="alert"><p>{r.error}</p>{!r.text && <button type="button" className="plain" disabled={pending} onClick={() => start(() => rewriteReply(r.id, r.notes))}>Try again</button>}</div>
  );
  if (!r.text) return <div className="reply">{error}<div className="row">{remove}</div></div>;
  if (draft !== null)
    return (
      <div className="reply">
        <textarea aria-label="Your answer" rows={10} value={draft} onChange={(e) => setDraft(e.target.value)} />
        <p className="sub">{lengthNote({ ...r, text: draft })}</p>
        <div className="row">
          <button type="button" className="primary" disabled={pending || !draft.trim()} onClick={() => start(async () => { await editReply(r.id, draft); setDraft(null); })}>Save answer</button>
          <button type="button" className="text" onClick={() => setDraft(null)}>Cancel</button>
        </div>
      </div>
    );
  return (
    <div className="reply">
      {error}
      <p className="written">{r.text}</p>
      {problems.length > 0 && <div className="notice"><div>{problems.map((p) => <p key={p}>{p}</p>)}</div><button type="button" className="plain" disabled={pending} onClick={() => start(() => acceptReply(r.id))}>It’s right</button></div>}
      {problems.length > 0 && <p className="sub">{lengthNote(r)}</p>}
      <div className="row">
        <Copy text={r.text} className="primary" />
        <button type="button" className="plain" onClick={() => setDraft(r.text)}>Edit</button>
        {overBy(r) > 0 && <button type="button" className="plain" disabled={pending} onClick={() => start(() => cutReply(r.id))}>Shorten</button>}
        <button type="button" className="plain" aria-expanded={notes !== null} onClick={() => setNotes(notes === null ? r.notes : null)}>Rewrite</button>
        {kept ? <span className="sub">Saved for other jobs</span> : <button type="button" className="text" disabled={pending} onClick={() => start(() => keepReply(r.id))}>Save for other jobs</button>}
        {remove}
      </div>
      {(r.ask.length > 0 || notes !== null) && (
        <div className="better">
          {r.ask.length > 0 && <div><h3>Only you know this</h3><p className="sub">Rough notes are fine. Your answers go into the next version.</p></div>}
          {r.ask.map((q, i) => <label key={q}>{q}<textarea rows={2} value={said[i] ?? ""} onChange={(e) => setSaid(r.ask.map((_, n) => (n === i ? e.target.value : said[n] ?? "")))} /></label>)}
          {notes !== null && <label>Your notes<textarea rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} /></label>}
          <p className="sub">This replaces the answer above, including your own edits.</p>
          <button type="button" className="plain" disabled={pending || (notes === null && !said.some((s) => s.trim()))}
            onClick={() => start(() => rewriteReply(r.id, addNotes(notes ?? r.notes, r.ask, said)))}>Write it again</button>
        </div>
      )}
      {cited.length > 0 && (
        <details className="more">
          <summary>See the {cited.length === 1 ? "profile fact" : `${cited.length} profile facts`} behind this answer</summary>
          <ul className="evidence">{cited.map((f) => <li key={f.id} className={f.confirmed ? "" : "bad"}>{f.text}</li>)}</ul>
        </details>
      )}
    </div>
  );
}
