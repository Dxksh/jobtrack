"use client";

import { useEffect, useState, useTransition } from "react";
import { acceptPrep, addPreps, deletePrep, editPrep, improvePrep, suggestQuestions } from "@/app/actions";
import { clock, drafted } from "@/lib/prep";
import { addNotes } from "@/lib/replies";
import type { Fact, Prep } from "@/lib/types";
import { ConfirmButton, Submit } from "./bits";

type Item = { prep: Prep; problems: string[] };

export function Prepare({ jobId, items, facts }: { jobId: string; items: Item[]; facts: Fact[] }) {
  const [practising, setPractising] = useState<string | null>(null);
  const ready = items.map((i) => i.prep).filter((p) => drafted(p) && !p.writing);
  const suggesting = items.some(({ prep }) => prep.question === "" && prep.writing);
  if (practising !== null && ready.length) return <Practice list={ready} first={practising} onStop={() => setPractising(null)} />;
  return (
    <div className="prep">
      <section>
        <div className="top"><h2>Your questions</h2>{ready.length > 1 && <button type="button" className="plain" onClick={() => setPractising(ready[0].id)}>Practise them all</button>}</div>
        {items.length === 0
          ? <p className="empty">None yet. Paste questions you’ve been given or want to practise, or let Claude suggest some.</p>
          : <ul className="qas">{items.map((i, n) => <Row key={i.prep.id} {...i} facts={facts} startOpen={n === 0} onPractise={() => setPractising(i.prep.id)} />)}</ul>}
      </section>
      <aside>
        <form className="card" action={addPreps.bind(null, jobId)}>
          <h2>Add questions</h2>
          <label>Paste one or more, each on its own line<textarea name="questions" rows={5} required placeholder="Tell us about a time you worked in a team" /></label>
          <Submit>Draft my notes</Submit>
        </form>
        <form className="card" action={suggestQuestions.bind(null, jobId)}>
          <h2>Not sure what they’ll ask?</h2>
          <p className="sub">Claude picks five likely ones from the job posting and drafts notes for each.</p>
          {suggesting ? <p>Choosing them now.</p> : <Submit className="plain">Suggest questions</Submit>}
        </form>
      </aside>
    </div>
  );
}

function Row({ prep: p, problems, facts, startOpen, onPractise }: Item & { facts: Fact[]; startOpen: boolean; onPractise: () => void }) {
  const [open, setOpen] = useState(startOpen);
  const bad = !p.writing && (p.error !== "" || problems.length > 0);
  const state = p.writing ? "Being written" : p.error && !drafted(p) ? "Not written" : problems.length ? "To check" : p.suggested ? "Likely" : "You added this";
  return (
    <li>
      <button type="button" className="q" aria-expanded={open} onClick={() => setOpen(!open)}><b>{p.question || "Suggested questions"}</b><span className={bad ? "bad" : ""}>{state}</span></button>
      {open && (p.writing
        ? <p className="reply sub" role="status">{p.question ? "Claude is drafting your notes. It takes about 10 to 30 seconds." : "Claude is choosing likely questions. It takes about 20 seconds."}</p>
        : <Notes key={p.open + p.points.join() + p.error} p={p} problems={problems} facts={facts} onPractise={onPractise} />)}
    </li>
  );
}

function Notes({ p, problems, facts, onPractise }: { p: Prep; problems: string[]; facts: Fact[]; onPractise: () => void }) {
  const [draft, setDraft] = useState<{ open: string; points: string } | null>(null);
  const [said, setSaid] = useState("");
  const [pending, start] = useTransition();
  const cited = facts.filter((f) => p.facts.includes(f.id));
  const remove = <ConfirmButton label="Delete" confirm="Delete this question" action={deletePrep.bind(null, p.id)} />;
  const error = p.error && (
    <div className="notice" role="alert"><p>{p.error}</p><button type="button" className="plain" disabled={pending} onClick={() => start(() => improvePrep(p.id, p.notes))}>Try again</button></div>
  );

  if (!drafted(p)) return <div className="reply">{error}<div className="row">{remove}</div></div>;
  if (draft)
    return (
      <div className="reply">
        <label>Start with<textarea rows={3} value={draft.open} onChange={(e) => setDraft({ ...draft, open: e.target.value })} /></label>
        <label>Then cover, one point on each line<textarea rows={7} value={draft.points} onChange={(e) => setDraft({ ...draft, points: e.target.value })} /></label>
        <div className="row">
          <button type="button" className="primary" disabled={pending || !(draft.open + draft.points).trim()} onClick={() => start(async () => { await editPrep(p.id, draft.open, draft.points); setDraft(null); })}>Save notes</button>
          <button type="button" className="text" onClick={() => setDraft(null)}>Cancel</button>
        </div>
      </div>
    );
  return (
    <div className="reply">
      {error}
      {p.why && <p className="sub">Why it’s likely: {p.why}</p>}
      <Script p={p} headed />
      {p.followUp && <div><h3>They might then ask</h3><p>{p.followUp}</p></div>}
      {problems.length > 0 && <div className="notice"><div>{problems.map((t) => <p key={t}>{t}</p>)}</div><button type="button" className="plain" disabled={pending} onClick={() => start(() => acceptPrep(p.id))}>It’s right</button></div>}
      <div className="row">
        <button type="button" className="primary" onClick={onPractise}>Practise this</button>
        <button type="button" className="plain" onClick={() => setDraft({ open: p.open, points: p.points.join("\n") })}>Edit notes</button>
        {remove}
      </div>
      {p.ask && (
        <div className="better">
          <div><h3>Only you know this</h3><p className="sub">Rough notes are fine. This rewrites the notes above, including your own edits.</p></div>
          <label>{p.ask}<textarea rows={2} value={said} onChange={(e) => setSaid(e.target.value)} /></label>
          <button type="button" className="plain" disabled={pending || !said.trim()} onClick={() => start(() => improvePrep(p.id, addNotes(p.notes, [p.ask], [said])))}>Improve my notes</button>
        </div>
      )}
      {cited.length > 0 && (
        <details className="more">
          <summary>See the {cited.length === 1 ? "profile fact" : `${cited.length} profile facts`} behind these notes</summary>
          <ul className="evidence">{cited.map((f) => <li key={f.id} className={f.confirmed ? "" : "bad"}>{f.text}</li>)}</ul>
        </details>
      )}
    </div>
  );
}

function Script({ p, headed = false }: { p: Prep; headed?: boolean }) {
  return (
    <>
      {p.open && <div>{headed && <h3>Start with</h3>}<p>{p.open}</p></div>}
      {p.points.length > 0 && <div>{headed && <h3>Then cover</h3>}<ul className="pts">{p.points.map((t, i) => <li key={i}>{t}</li>)}</ul></div>}
    </>
  );
}

function Practice({ list, first, onStop }: { list: Prep[]; first: string; onStop: () => void }) {
  const [at, setAt] = useState(Math.max(0, list.findIndex((p) => p.id === first)));
  const [think, setThink] = useState(30);
  const [answer, setAnswer] = useState(120);
  const [notes, setNotes] = useState(false);
  /** When the current question was started, or null before Start. */
  const [started, setStarted] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const spent = started === null ? 0 : Math.max(0, Math.floor((now - started) / 1000));
  const phase = started === null ? "ready" : spent < think ? "think" : spent < think + answer ? "answer" : "over";
  const running = phase === "think" || phase === "answer";
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [running]);

  const p = list[Math.min(at, list.length - 1)];
  const left = phase === "ready" ? think : phase === "think" ? think - spent : phase === "answer" ? think + answer - spent : 0;
  const begin = () => { const t = Date.now(); setNow(t); setStarted(t); };
  const pick = (label: string, value: number, set: (n: number) => void, options: number[]) => (
    <label>{label}<select className="plain" value={value} disabled={running} onChange={(e) => { set(Number(e.target.value)); setStarted(null); }}>
      {options.map((s) => <option key={s} value={s}>{s < 60 ? `${s} seconds` : `${s / 60} ${s === 60 ? "minute" : "minutes"}`}</option>)}
    </select></label>
  );
  return (
    <section className="practice" aria-label="Practice">
      {list.length > 1 && <p className="sub">Question {at + 1} of {list.length}</p>}
      <h2>{p.question}</h2>
      <div>
        <p role="status">{{ ready: "Ready when you are", think: "Think", answer: "Answer out loud", over: "Time’s up" }[phase]}</p>
        <p className="clock" aria-hidden="true">{clock(left)}</p>
      </div>
      <div className="row">{pick("Time to think", think, setThink, [15, 30, 60, 120])}{pick("Time to answer", answer, setAnswer, [60, 90, 120, 180, 300])}</div>
      <div className="row">
        <button type="button" className={running ? "plain" : "primary"} onClick={begin}>{phase === "ready" ? "Start" : "Start again"}</button>
        {phase === "think" && <button type="button" className="plain" onClick={() => { const t = Date.now(); setNow(t); setStarted(t - think * 1000); }}>I’m ready to answer</button>}
        <button type="button" className="plain" aria-expanded={notes} onClick={() => setNotes(!notes)}>{notes ? "Hide my notes" : "Show my notes"}</button>
        {at + 1 < list.length && <button type="button" className="plain" onClick={() => { setAt(at + 1); setStarted(null); setNotes(false); }}>Next question</button>}
        <button type="button" className="text" onClick={onStop}>Stop practising</button>
      </div>
      {notes && <div className="script"><Script p={p} /></div>}
    </section>
  );
}
