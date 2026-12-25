"use client";

import Link from "next/link";
import { useOptimistic, useTransition } from "react";
import { anotherAssessment, markAssessed, markChased, setDate, setStage } from "@/app/actions";
import { shortDay } from "@/lib/dates";
import type { Todo } from "@/lib/todo";
import { STAGES, type Job, type Stage } from "@/lib/types";
import { Progress, Submit } from "./bits";

export function StagePicker({ job }: { job: Job }) {
  const [stage, show] = useOptimistic(job.stage);
  const [, start] = useTransition();
  return (
    <div className="stage">
      <label>Stage
        <select value={stage} onChange={(e) => {
          const next = e.target.value as Stage;
          start(async () => {
            show(next);
            await setStage(job.id, next);
          });
        }}>
          {STAGES.map((s) => <option key={s}>{s}</option>)}
        </select>
      </label>
      <Progress stage={stage} />
    </div>
  );
}

function DateBox({ job, which, label }: { job: Job; which: "assessBy" | "interviewAt"; label: string }) {
  const [, start] = useTransition();
  return (
    <label>{label}
      <input key={which} type={which === "assessBy" ? "date" : "datetime-local"} defaultValue={job[which]} onChange={(e) => {
        const value = e.target.value;
        // Typing a year passes through 0002, 0020 and 0202 on the way to 2027.
        if (value === "" || value >= "2000") start(() => setDate(job.id, which, value));
      }} />
    </label>
  );
}

/** The one thing to do next for this job. */
export function NextStep({ job, step, tab }: { job: Job; step: Todo | null; tab: string }) {
  const act = (action: (id: string) => Promise<void>, label: string, className = "primary") => <form action={action.bind(null, job.id)}><Submit className={className}>{label}</Submit></form>;
  const bar = (title: string, children: React.ReactNode) => <section className="now" aria-label="Next step"><h2>{title}</h2><div className="row">{children}</div></section>;
  const waiting = (since: string) => `Waiting for a reply${since ? `, ${since}` : ""}`;

  switch (job.stage) {
    case "To apply": {
      if (!step || job.busy) return null;
      const ready = step.title === "Send your application";
      const elsewhere = !ready && !step.href.endsWith(`tab=${tab}`);
      return bar(step.title, <>
        {job.url && <a className="text" href={job.url} target="_blank" rel="noreferrer">Open the posting</a>}
        {act((id) => setStage(id, "Applied"), "Mark as applied", ready ? "primary" : "text")}
        {elsewhere && <Link className="primary" href={step.href}>{step.action}</Link>}
      </>);
    }
    case "Applied":
      return bar(step?.title ?? waiting(job.chasedOn ? `chased ${shortDay(job.chasedOn)}` : job.appliedOn && `applied ${shortDay(job.appliedOn)}`), act(markChased, "I’ve chased it", step ? "primary" : "text"));
    case "Assessment":
      if (!job.assessedOn) return bar("Do your assessment", <><DateBox job={job} which="assessBy" label="Due" />{act(markAssessed, "I’ve done it")}</>);
      return bar(step?.title ?? waiting(job.chasedOn > job.assessedOn ? `chased ${shortDay(job.chasedOn)}` : `assessment done ${shortDay(job.assessedOn)}`), <>
        {act(anotherAssessment, "I have another one", "text")}{act(markChased, "I’ve chased it", step ? "primary" : "text")}
      </>);
    case "Interview":
      return bar(step?.title.startsWith("How") ? step.title : "Prepare for your interview", <DateBox job={job} which="interviewAt" label="When" />);
    default:
      return null;
  }
}
