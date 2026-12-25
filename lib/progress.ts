import { shortDay } from "./dates.ts";
import { STAGES, type Job, type Stage } from "./types.ts";

export const STEPS = STAGES.length - 1;

/** How many of the five steps a job has reached. A rejected job has none. */
export const stepsDone = (stage: Stage) => (stage === "Rejected" ? 0 : STAGES.indexOf(stage) + 1);

export type Dates = Pick<Job, "stage" | "closes" | "assessBy" | "assessedOn" | "interviewAt">;

/** The date that matters at this stage, or nothing when it has none. */
export function nextDate(job: Dates, today: string): string {
  switch (job.stage) {
    case "To apply":
      return job.closes && `${job.closes < today ? "closed" : "closes"} ${shortDay(job.closes)}`;
    case "Assessment":
      if (job.assessedOn) return `done ${shortDay(job.assessedOn)}`;
      return job.assessBy && `${job.assessBy < today ? "was due" : "due"} ${shortDay(job.assessBy)}`;
    case "Interview":
      return job.interviewAt && `${shortDay(job.interviewAt)}, ${job.interviewAt.slice(11, 16)}`;
    default:
      return "";
  }
}

/** The last thing that happened to a job that is waiting or finished. */
export function lastDate(job: Pick<Job, "stage" | "appliedOn" | "assessedOn" | "chasedOn" | "updatedAt">): string {
  const done = job.stage === "Assessment" ? job.assessedOn : job.stage === "Applied" ? job.appliedOn : "";
  if (!done) return shortDay(job.updatedAt);
  if (job.chasedOn > done) return `Chased ${shortDay(job.chasedOn)}`;
  return `${job.stage === "Assessment" ? "Done" : "Sent"} ${shortDay(done)}`;
}
