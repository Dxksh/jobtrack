"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { downloadRegister, pickSponsor, setVisaAside } from "@/app/actions";
import type { VisaView } from "@/lib/visa";

export function VisaCheck({ jobId, view, setAside }: { jobId: string; view: VisaView; setAside: boolean }) {
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState("");
  const act = (work: () => Promise<void>, problem = "That didn’t save. Try again.") =>
    start(async () => {
      setFailed("");
      try {
        await work();
      } catch {
        setFailed(problem);
      }
    });

  if (setAside && view.setAside)
    return (
      <section className="visa" aria-live="polite">
        <h2>Visa</h2>
        <p>{view.blocker ? "You chose to ignore the visa warning for this job." : "You said sponsorship doesn’t matter for this job."}</p>
        <button type="button" className="text" disabled={pending} onClick={() => act(() => setVisaAside(jobId, false))}>Undo</button>
      </section>
    );
  return (
    <section className={view.blocker ? "visa stop" : "visa"} aria-live="polite">
      <h2>Visa</h2>
      <div className="say">
        <p><b>{view.say}</b></p>
        {view.quote && <p>The posting says: “{view.quote}”</p>}
        {view.detail && <p className="sub">{view.detail}</p>}
        {view.pick && (
          <fieldset disabled={pending}>
            <legend>Is it one of these?</legend>
            {view.pick.map((s) => (
              <label key={`${s.name}|${s.town}`}>
                <input type="radio" name="sponsor" onChange={() => act(() => pickSponsor(jobId, s))} />{[s.name, s.town].filter(Boolean).join(", ")}
              </label>
            ))}
            <label><input type="radio" name="sponsor" onChange={() => act(() => pickSponsor(jobId, null))} />None of these</label>
          </fieldset>
        )}
        {view.next === "profile" && <p><Link href="/profile">Set your visa end date</Link></p>}
        {view.next === "download" && (
          <p><button type="button" className="text" disabled={pending} onClick={() => act(downloadRegister, "The register couldn’t be downloaded. Check your internet connection, then try again.")}>
            {pending ? "Downloading" : "Download the register"}
          </button></p>
        )}
        {failed && <p className="bad" role="alert">{failed}</p>}
      </div>
      {view.setAside && <button type="button" className="plain" disabled={pending} onClick={() => act(() => setVisaAside(jobId, true))}>{view.setAside}</button>}
    </section>
  );
}
