"use client";

import { useOptimistic, useState, useTransition } from "react";
import { addFact, confirmFact, deleteFact, editFact } from "@/app/actions";
import type { Entry, Fact } from "@/lib/types";
import { ConfirmButton, Submit } from "./bits";

export function FactRow({ fact }: { fact: Fact }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [ticked, tick] = useOptimistic(fact.confirmed);

  if (draft !== null)
    return (
      <div className="fact editing" id={fact.id}>
        <textarea aria-label="Fact" rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} />
        <div className="row">
          <button className="primary" disabled={pending || !draft.trim()} onClick={() => start(async () => { await editFact(fact.id, draft); setDraft(null); })}>Save fact</button>
          <button className="text" onClick={() => setDraft(null)}>Cancel</button>
          <ConfirmButton label="Delete" confirm="Delete this fact" action={deleteFact.bind(null, fact.id)} />
        </div>
      </div>
    );
  return (
    <div className="fact" id={fact.id}>
      <input
        type="checkbox" id={`tick-${fact.id}`} checked={ticked}
        onChange={(e) => { const yes = e.target.checked; start(async () => { tick(yes); await confirmFact(fact.id, yes); }); }}
      />
      <label htmlFor={`tick-${fact.id}`}>{fact.text}{fact.note && <small>{fact.note}</small>}</label>
      <button className="text" onClick={() => setDraft(fact.text)}>Edit</button>
    </div>
  );
}

const KIND_NAMES = { experience: "Job", project: "Project", leadership: "Leadership or volunteering", education: "Education" };

export function AddFact({ entries }: { entries: Entry[] }) {
  const [open, setOpen] = useState(false);
  const [entryId, setEntryId] = useState(entries[0]?.id ?? "new");
  if (!open) return <button className="primary" onClick={() => setOpen(true)}>Add a fact</button>;
  return (
    <form className="ask addfact" action={async (form) => { await addFact(form); setOpen(false); }}>
      <div className="details">
        <label className="wide">What did you do?<textarea name="text" rows={3} required autoFocus placeholder="What it was, what you used, and the result" /></label>
        <label className="wide">Where does it belong?
          <select name="entryId" className="plain" value={entryId} onChange={(e) => setEntryId(e.target.value)}>
            {entries.map((e) => <option key={e.id} value={e.id}>{e.kind === "experience" || e.kind === "education" ? e.org : e.title}</option>)}
            <option value="new">Somewhere new</option>
          </select>
        </label>
        {entryId === "new" && (
          <>
            <label>Type<select name="kind" className="plain">{Object.entries(KIND_NAMES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
            <label>Role or title<input name="title" required /></label>
            <label>Organisation<input name="org" /></label>
            <label>Location<input name="location" /></label>
            <label>Dates<input name="dates" placeholder="Sept 2024 – Sept 2025" /></label>
          </>
        )}
      </div>
      <div className="row"><Submit>Save fact</Submit><button type="button" className="text" onClick={() => setOpen(false)}>Cancel</button></div>
    </form>
  );
}
