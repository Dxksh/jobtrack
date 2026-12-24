import { flags, letterFlags } from "./check.ts";
import { today } from "./dates.ts";
import * as db from "./db.ts";
import { register } from "./register.ts";
import { findSponsor } from "./sponsors.ts";
import { todos, type JobState } from "./todo.ts";
import type { Cv, Fact, Job } from "./types.ts";
import { appearsIn, visaView, type VisaView } from "./visa.ts";

export const cvFlags = (job: Job, cv: Cv, facts: Fact[]) => flags(cv.doc, facts, `${job.title} ${job.company}`);

export function letterState(job: Job) {
  const letter = db.letter(job.id);
  return letter && { letter, flags: letterFlags(letter, job, db.facts(), db.entries()) };
}

/** What the visa section shows, or null when there is nothing to say. */
export function visaCheck(job: Job): VisaView | null {
  const signal = job.fit?.visa;
  if (!signal) return null;
  const visa = db.visa();
  if (!visa?.ends) {
    if (signal.sponsorship === "silent" || !appearsIn(signal.quote, job.posting)) return null;
    return { say: "The posting mentions visas or the right to work.", quote: signal.quote, next: "profile" };
  }
  const list = register();
  return visaView({
    signal, visa, posting: job.posting, company: job.company, choice: db.visaChoice(job.id),
    register: list && { date: list.date, ...findSponsor(job.company, list.sponsors) },
    added: job.createdAt.slice(0, 10), today: today(),
  });
}

/** Everything the home page shows. A job in the to-do list is left out of the recent list. */
export function overview() {
  const jobs = db.jobs();
  const facts = db.facts();
  const cvs = db.cvs();
  const open = db.questions().filter((q) => q.status === "open");
  const states = jobs.map((job): JobState => {
    const cv = cvs.get(job.id);
    return {
      job, hasCv: !!cv, pages: cv?.pages ?? 0,
      flagged: cv ? Object.keys(cvFlags(job, cv, facts)).length : 0,
      openQuestions: open.filter((q) => q.jobId === job.id).length,
    };
  });
  const todo = todos(states, facts.filter((f) => !f.confirmed).length, today());
  const listed = new Set(todo.map((t) => t.jobId));
  return {
    todo,
    recent: jobs.filter((j) => !listed.has(j.id)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 4),
    total: jobs.length,
    sent: jobs.filter((j) => j.stage !== "To apply").length,
    waiting: jobs.filter((j) => j.stage === "Applied").length,
    assessments: jobs.filter((j) => j.stage === "Assessment").length,
    interviews: jobs.filter((j) => j.stage === "Interview").length,
    busy: jobs.some((j) => j.busy),
  };
}
