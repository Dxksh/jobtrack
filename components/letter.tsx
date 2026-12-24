"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { acceptParagraph, editParagraph, removeParagraph, saveAddress, startLetter } from "@/app/actions";
import { letterLinks } from "@/lib/latex";
import type { Contact, Fact, Job, Letter, Paragraph } from "@/lib/types";
import { Submit } from "./bits";
import { SavePdf } from "./save-pdf";

export function LetterForm({ job, letter }: { job: Job; letter: Letter | null }) {
  return (
    <form action={startLetter.bind(null, job.id)} className="why">
      <div>
        <h2>Before Claude writes your letter</h2>
        <p className="sub">Only you know these. Rough notes are fine. Leave one empty and the letter won’t give a reason for it.</p>
      </div>
      <label>Why this role?<textarea name="whyRole" rows={4} defaultValue={letter?.whyRole} /></label>
      <label>Why this company?<textarea name="whyCompany" rows={4} defaultValue={letter?.whyCompany} /></label>
      {letter && <label>What should change?<textarea name="note" rows={2} placeholder="Optional. For example: shorter, more about data" /></label>}
      {letter && <p className="sub">This replaces the whole letter, including your own edits.</p>}
      {job.busy ? <p className="sub">Claude is still working on this job. You can write the letter once that finishes.</p> : (
        <div className="row">
          <Submit>{letter ? "Write it again" : "Write my letter"}</Submit>
          {letter && <Link href={`/jobs/${job.id}?step=letter`}>Keep the letter I have</Link>}
        </div>
      )}
    </form>
  );
}

export function LetterEditor({ job, letter, flags, facts, contact, folder }: {
  job: Job; letter: Letter; flags: Record<string, string[]>; facts: Fact[]; contact: Contact; folder: string;
}) {
  const flagged = letter.paragraphs.filter((p) => flags[p.id]);
  const [picked, setPicked] = useState<string | null>(flagged[0]?.id ?? null);
  const paragraph = letter.paragraphs.find((p) => p.id === picked);
  const missing = [!letter.whyRole && "this role", !letter.whyCompany && "this company"].filter(Boolean).join(" or ");

  return (
    <div className="cv">
      <article className="sheet letter" aria-label="Your cover letter">
        <p className="from"><b>{contact.name}</b>{[contact.phone, ...letterLinks(contact).map((l) => l.label)].filter(Boolean).map((t) => <span key={t}>{t}</span>)}</p>
        {letter.address && <p className="to">{letter.address}</p>}
        <p className="about"><b>{letter.heading || job.title}</b></p>
        {letter.paragraphs.map((p) => (
          <button key={p.id} type="button" onClick={() => setPicked(p.id)} aria-pressed={p.id === picked} className={flags[p.id] ? "line flag" : "line"}>{p.text}</button>
        ))}
        <p>Kind regards,<br />{contact.name}</p>
      </article>

      <aside className="side">
        <section>
          <p className="state">
            {letter.pages === 1 ? "Fits on one page." : <strong className="bad">Runs to {letter.pages} pages. Shorten or remove a paragraph.</strong>}{" "}
            {flagged.length > 0 && <strong className="bad">{flagged.length} {flagged.length === 1 ? "paragraph" : "paragraphs"} to check.</strong>}
          </p>
          <div className="row">
            <SavePdf jobId={job.id} kind="letter" folder={folder} className="primary" anyway={flagged.length > 0 || letter.pages > 1} />
            <Link className="plain" href={`/jobs/${job.id}?step=letter&again=1`}>Rewrite</Link>
          </div>
        </section>
        {missing && (
          <section>
            <p>You didn’t say why you want {missing}, so the letter doesn’t either.</p>
            <p><Link href={`/jobs/${job.id}?step=letter&again=1`}>Add a reason</Link></p>
          </section>
        )}
        {paragraph
          ? <ParagraphPanel key={paragraph.id + paragraph.text} jobId={job.id} p={paragraph} letter={letter} problems={flags[paragraph.id]} facts={facts}
              first={paragraph.id === letter.paragraphs[0].id} onClose={() => setPicked(null)}
              onNext={() => setPicked(flagged.find((f) => f.id !== paragraph.id)?.id ?? null)} />
          : <AddressPanel key={letter.address} jobId={job.id} address={letter.address} />}
      </aside>
    </div>
  );
}

function useSave() {
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const save = (work: () => Promise<void>, after?: () => void) =>
    start(async () => {
      setError("");
      try {
        await work();
        after?.();
      } catch {
        setError("That didn’t save. Check the app is still running, then try again.");
      }
    });
  return { save, pending, error: error && <p className="bad" role="alert">{error}</p> };
}

function AddressPanel({ jobId, address }: { jobId: string; address: string }) {
  const [draft, setDraft] = useState(address);
  const { save, pending, error } = useSave();
  return (
    <section>
      <p className="sub">Click a paragraph to see where it comes from, or to change it.</p>
      <div className="rewrite">
        <label>Company address (optional)<textarea rows={4} value={draft} onChange={(e) => setDraft(e.target.value)} /></label>
        <button type="button" className="plain" disabled={pending || draft.trim() === address} onClick={() => save(() => saveAddress(jobId, draft))}>{pending ? "Saving" : "Save address"}</button>
        {error}
      </div>
    </section>
  );
}

function ParagraphPanel({ jobId, p, letter, problems, facts, first, onClose, onNext }: {
  jobId: string; p: Paragraph; letter: Letter; problems?: string[]; facts: Fact[]; first: boolean; onClose: () => void; onNext: () => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const { save, pending, error } = useSave();
  const cited = p.facts.map((id) => facts.find((f) => f.id === id)).filter((f) => f !== undefined);

  return (
    <section aria-live="polite">
      <h2>{problems ? "Why this is flagged" : p.standard ? "Standard wording" : "Where this comes from"}</h2>
      {problems?.map((t) => <p key={t}>{t}</p>)}
      {p.accepted && <p className="sub">You said this paragraph is right.</p>}
      <ul className="evidence">
        {p.from.includes("role") && letter.whyRole && <li>Your answer: {letter.whyRole}</li>}
        {p.from.includes("company") && letter.whyCompany && <li>Your answer: {letter.whyCompany}</li>}
        {cited.map((f) => (
          <li key={f.id} className={f.confirmed ? "" : "bad"}>{f.text}{!f.confirmed && <> <Link href={`/profile#${f.id}`}>Confirm it</Link></>}</li>
        ))}
        {p.from.includes("posting") && <li>The job posting</li>}
      </ul>
      {draft === null ? (
        <div className="row">
          <button type="button" className="plain" onClick={() => setDraft(p.text)}>Edit</button>
          {problems && <button type="button" className="plain" disabled={pending} onClick={() => save(() => acceptParagraph(jobId, p.id), onNext)}>It’s right</button>}
          {!first && <button type="button" className="text" disabled={pending} onClick={() => save(() => removeParagraph(jobId, p.id), onClose)}>Remove</button>}
          <button type="button" className="text" onClick={onClose}>Close</button>
        </div>
      ) : (
        <div className="rewrite">
          <label>New wording<textarea rows={9} value={draft} onChange={(e) => setDraft(e.target.value)} /></label>
          <div className="row">
            <button type="button" className="primary" disabled={pending || !draft.trim()} onClick={() => save(() => editParagraph(jobId, p.id, draft), () => setDraft(null))}>{pending ? "Saving" : "Save"}</button>
            <button type="button" className="text" onClick={() => setDraft(null)}>Cancel</button>
          </div>
        </div>
      )}
      {error}
    </section>
  );
}
