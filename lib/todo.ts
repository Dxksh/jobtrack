import { dayAndTime, daysBetween, shortDay, weekday } from "./dates.ts";
import type { Job } from "./types.ts";

export type JobState = { job: Job; openQuestions: number; hasCv: boolean; flagged: number; pages: number };
export type Todo = { jobId?: string; title: string; detail: string; action: string; href: string; done?: "chased" | "assessed" };

const CHASE_AFTER_DAYS = 14;
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** The one next thing to do for a job, or null when there is nothing. */
export function nextStep({ job, openQuestions, hasCv, flagged, pages }: JobState, today: string): Todo | null {
  const name = [job.title || "New job", job.company].filter(Boolean).join(" at ");
  const closed = job.closes && job.closes < today;
  const detail = job.closes ? `${name}, ${closed ? "closed" : "closes"} ${shortDay(job.closes)}` : name;
  const make = (title: string, action: string, tab: string, more = detail): Todo => ({
    jobId: job.id, title, detail: more, action, href: `/jobs/${job.id}?tab=${tab}`,
  });

  switch (job.stage) {
    case "To apply":
      if (job.busy) return make({ fit: "Checking the fit now", cv: "Writing your CV now", letter: "Writing your cover letter now" }[job.busy], "Open job", job.busy);
      if (job.error) return make("Something went wrong", "See why", job.fit ? "cv" : "fit");
      if (hasCv && pages > 1) return make("Get your CV onto one page", "Open CV", "cv");
      if (hasCv && flagged) return make(`Check ${count(flagged, "line")} on your CV`, "Open CV", "cv");
      if (hasCv) return make("Send your application", "Apply", "cv");
      if (openQuestions) return make(`Answer ${count(openQuestions, "question")}`, "Answer", "fit");
      return make("Write your CV", "Open job", "fit");
    case "Applied": {
      const since = job.chasedOn || job.appliedOn;
      if (!since || daysBetween(since, today) < CHASE_AFTER_DAYS) return null;
      return {
        ...make(`No reply from ${job.company || "the company"}`, "Open job", "details",
          `${job.title}, ${job.chasedOn ? "chased" : "applied"} ${shortDay(since)}`),
        done: "chased",
      };
    }
    case "Assessment": {
      if (!job.assessedOn) {
        const late = job.assessBy && job.assessBy < today;
        const title = late ? "Did you do the assessment?" : `Do your assessment${job.assessBy ? ` by ${weekday(job.assessBy)}` : ""}`;
        return { ...make(title, "Prepare", "prepare", late ? `${name}, due ${shortDay(job.assessBy)}` : name), done: "assessed" };
      }
      const since = job.chasedOn > job.assessedOn ? job.chasedOn : job.assessedOn;
      if (daysBetween(since, today) < CHASE_AFTER_DAYS) return null;
      return {
        ...make(`No reply from ${job.company || "the company"}`, "Open job", "details",
          `${job.title}, ${since === job.assessedOn ? "assessment done" : "chased"} ${shortDay(since)}`),
        done: "chased",
      };
    }
    case "Interview":
      if (!job.interviewAt) return make("Add your interview date", "Add date", "prepare", name);
      if (job.interviewAt.slice(0, 10) < today) return make("How did the interview go?", "Update", "prepare", name);
      return make(`Prepare for your interview, ${dayAndTime(job.interviewAt)}`, "Prepare", "prepare", name);
    default:
      return null;
  }
}

type Dated = Pick<Job, "stage" | "closes" | "assessBy" | "assessedOn" | "interviewAt">;
/** The date that matters at this stage, or empty. */
const dueOn = (j: Dated) => (j.stage === "To apply" ? j.closes : j.stage === "Assessment" && !j.assessedOn ? j.assessBy : j.stage === "Interview" ? j.interviewAt : "");
const DUE: Partial<Record<Job["stage"], string>> = { "To apply": "Application closes", Assessment: "Assessment due", Interview: "Interview" };

/** The line under Home's date: what's due next, and how many new jobs there are. Empty when there is nothing to say. */
export function headline(jobs: Dated[], fresh: number, today: string): string {
  const next = jobs.filter((j) => dueOn(j) >= today).sort((a, b) => dueOn(a).localeCompare(dueOn(b)))[0];
  const parts: string[] = [];
  if (next) {
    const days = daysBetween(today, dueOn(next)), time = dueOn(next).slice(11, 16);
    parts.push(`${DUE[next.stage]} ${days > 1 ? `in ${days} days` : `${days ? "tomorrow" : "today"}${time && ` at ${time}`}`}.`);
  }
  if (fresh) parts.push(`${fresh === 1 ? "One new job" : `${fresh} new jobs`} worth a look.`);
  return parts.join(" ");
}

export function todos(states: JobState[], unconfirmed: number, today: string): Todo[] {
  const due = (j: Job) => (j.stage === "Interview" ? j.interviewAt : j.stage === "Assessment" ? (j.assessedOn ? "" : j.assessBy) : j.closes) || "9999";
  const list = [...states]
    .sort((a, b) => due(a.job).localeCompare(due(b.job)) || b.job.createdAt.localeCompare(a.job.createdAt))
    .map((s) => nextStep(s, today))
    .filter((t) => t !== null);
  if (unconfirmed)
    list.push({
      title: `Confirm ${count(unconfirmed, "fact")} in your profile`,
      detail: `${unconfirmed === 1 ? "It" : "They"} can’t go on a CV until you do`,
      action: "Review",
      href: "/profile?show=unconfirmed",
    });
  return list;
}
