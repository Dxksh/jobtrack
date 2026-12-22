"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { addAnswers, deleteAnswer, editAnswer } from "@/app/actions";
import { namesAnother, splitAnswers, type Draft } from "@/lib/answers";
import type { Answer } from "@/lib/types";
import { ConfirmButton } from "./bits";

const LONG = 160;

/** On a job, `company` is who he is applying to. On the Answers page, `manage` adds editing. */
export function AnswerList({ answers, companies, company, manage = false }: {
  answers: Answer[]; companies: string[]; company?: string; manage?: boolean;
}) {
  const [query, setQuery] = useState("");
  if (!answers.length)
    return manage
      ? <p className="empty">Nothing saved yet. Add answers to questions that keep coming up, such as your notice period or your strengths.</p>
      : <p className="empty">Nothing saved yet. <Link href="/answers">Add answers</Link></p>;
  const q = query.trim().toLowerCase();
  const shown = answers.filter((a) => `${a.question} ${a.answer}`.toLowerCase().includes(q));
  return (
    <>
      <input className="find" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search your answers" aria-label="Search your answers" />
      <ul className="answers">
        {shown.map((a) => <Row key={a.id} a={a} other={namesAnother(`${a.question} ${a.answer}`, companies, company)} company={company} manage={manage} />)}
        {!shown.length && <li><p className="sub">No saved answers match.</p></li>}
      </ul>
    </>
  );
}

function Row({ a, other, company, manage }: { a: Answer; other?: string; company?: string; manage: boolean }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<"" | "yes" | "no">("");
  const [pending, start] = useTransition();
  const long = a.answer.length > LONG || a.answer.includes("\n");

  async function copy() {
    try {
      await navigator.clipboard.writeText(a.answer);
      setCopied("yes");
    } catch {
      setCopied("no");
    }
    setTimeout(() => setCopied(""), 1500);
  }

  if (draft)
    return (
      <li className="edit">
        <input aria-label="Question" value={draft.question} onChange={(e) => setDraft({ ...draft, question: e.target.value })} />
        <textarea aria-label="Answer" rows={7} value={draft.answer} onChange={(e) => setDraft({ ...draft, answer: e.target.value })} />
        <div className="row">
          <button type="button" className="primary" disabled={pending || !draft.question.trim() || !draft.answer.trim()}
            onClick={() => start(async () => { await editAnswer(a.id, draft.question, draft.answer); setDraft(null); })}>Save answer</button>
          <button type="button" className="text" onClick={() => setDraft(null)}>Cancel</button>
        </div>
      </li>
    );
  return (
    <li>
      <div>
        <b>{a.question}</b>
        <p className={long && !open ? "said short" : "said"}>{a.answer}</p>
        {long && <button type="button" className="text" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Show less" : "Show all"}</button>}
        {other && <p className="bad">This names {other}.{company !== undefined && ` Change it before you send it${company ? ` to ${company}` : ""}.`}</p>}
      </div>
      <div className="row">
        {manage && <button type="button" className="text" onClick={() => setDraft({ question: a.question, answer: a.answer })}>Edit</button>}
        {manage && <ConfirmButton label="Delete" confirm="Delete this answer" action={deleteAnswer.bind(null, a.id)} />}
        <button type="button" className="plain" onClick={copy}>
          <span aria-live="polite">{copied === "yes" ? "Copied" : copied === "no" ? "Couldn’t copy" : other && !manage ? "Copy anyway" : "Copy"}</span>
        </button>
      </div>
    </li>
  );
}

export function AddAnswers() {
  const [text, setText] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [pending, start] = useTransition();
  const close = () => { setText(null); setDrafts([]); };
  const change = (i: number, part: Partial<Draft>) => setDrafts(drafts.map((d, n) => (n === i ? { ...d, ...part } : d)));
  const without = (i: number) => drafts.filter((_, n) => n !== i);
  const join = (i: number) => {
    const moved = [drafts[i].question, drafts[i].answer].filter(Boolean).join("\n");
    setDrafts(without(i).map((d, n) => (n === i - 1 ? { ...d, answer: `${d.answer}\n\n${moved}`.trim() } : d)));
  };
  const ready = drafts.every((d) => d.question.trim() && d.answer.trim());

  if (text === null) return <button type="button" className="primary" onClick={() => setText("")}>Add answers</button>;
  return (
    <div className="ask addanswers">
      {!drafts.length ? (
        <>
          <label htmlFor="bulk"><b>Paste one answer, or lots at once</b></label>
          <p className="sub">Start each one with its question on a line of its own, ending in a question mark.</p>
          <textarea id="bulk" rows={10} autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={"What is your notice period?\nOne month."} />
          <div className="row">
            <button type="button" className="primary" disabled={!text.trim()} onClick={() => setDrafts(splitAnswers(text))}>Check before saving</button>
            <button type="button" className="text" onClick={close}>Cancel</button>
          </div>
        </>
      ) : (
        <>
          <p><b>{drafts.length} {drafts.length === 1 ? "answer" : "answers"} found.</b> Fix anything that split in the wrong place, then save.</p>
          {drafts.map((d, i) => (
            <div className="draft" key={i}>
              <input aria-label={`Question ${i + 1}`} value={d.question} placeholder="What was the question?" onChange={(e) => change(i, { question: e.target.value })} />
              <textarea aria-label={`Answer ${i + 1}`} rows={Math.min(8, Math.ceil(d.answer.length / 120) + d.answer.split("\n").length)} value={d.answer} placeholder="Your answer" onChange={(e) => change(i, { answer: e.target.value })} />
              <div className="row">
                {i > 0 && <button type="button" className="text" onClick={() => join(i)}>Join to the one above</button>}
                <button type="button" className="text" onClick={() => setDrafts(without(i))}>Leave this out</button>
              </div>
            </div>
          ))}
          {!ready && <p className="bad">Each one needs a question and an answer.</p>}
          <div className="row">
            <button type="button" className="primary" disabled={pending || !ready} onClick={() => start(async () => { await addAnswers(drafts); close(); })}>
              {drafts.length === 1 ? "Save answer" : `Save all ${drafts.length}`}
            </button>
            <button type="button" className="text" onClick={() => setDrafts([])}>Back to the text</button>
            <button type="button" className="text" onClick={close}>Cancel</button>
          </div>
        </>
      )}
    </div>
  );
}
