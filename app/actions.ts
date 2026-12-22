"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { today } from "@/lib/dates";
import * as db from "@/lib/db";
import { KINDS, STAGES, type Kind, type Stage } from "@/lib/types";
import { changeLine, checkFit, shortenCv, writeCv } from "@/lib/work";

const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const refresh = () => revalidatePath("/", "layout");

// Jobs
export async function addJob(form: FormData) {
  const posting = field(form, "posting");
  if (!posting) return;
  const id = db.addJob(posting);
  checkFit(id);
  redirect(`/jobs/${id}?step=fit`);
}

export async function retryFit(id: string) {
  checkFit(id);
  refresh();
}

function moveTo(id: string, stage: Stage) {
  const job = db.job(id);
  if (!job) return;
  db.updateJob(id, { stage, ...(stage !== "To apply" && !job.appliedOn ? { appliedOn: today() } : {}) });
}

export async function setStage(id: string, stage: string) {
  if (!STAGES.includes(stage as Stage)) return;
  moveTo(id, stage as Stage);
  refresh();
}

export async function markChased(id: string) {
  db.updateJob(id, { chasedOn: today() });
  refresh();
}

export async function saveDetails(id: string, form: FormData) {
  const url = field(form, "url");
  db.updateJob(id, {
    title: field(form, "title") || "Untitled job",
    company: field(form, "company"),
    closes: field(form, "closes"),
    url: /^https?:\/\//i.test(url) ? url : url && !url.includes(":") ? `https://${url}` : "",
    appliedOn: field(form, "appliedOn"),
    interviewAt: field(form, "interviewAt"),
    notes: field(form, "notes"),
  });
  refresh();
}

export async function deleteJob(id: string) {
  db.deleteJob(id);
  refresh();
  redirect("/applications");
}

// Questions
export async function answerQuestion(id: string, form: FormData) {
  const answer = field(form, "answer");
  const entryId = field(form, "entryId");
  if (!answer || !db.entries().some((e) => e.id === entryId)) return;
  db.addFact(entryId, answer);
  db.closeQuestion(id, "saved");
  refresh();
}

export async function declineQuestion(id: string) {
  db.closeQuestion(id, "no");
  refresh();
}

// CV
export async function startCv(id: string, form: FormData) {
  writeCv(id, field(form, "templateId"), field(form, "note"));
  redirect(`/jobs/${id}?step=cv`);
}

export async function shorten(id: string) {
  shortenCv(id);
  refresh();
}

export async function editLine(jobId: string, lineId: string, text: string) {
  if (!text.trim()) return;
  await changeLine(jobId, lineId, (l) => ({ ...l, text: text.trim(), accepted: false }));
  refresh();
}

export async function acceptLine(jobId: string, lineId: string) {
  await changeLine(jobId, lineId, (l) => ({ ...l, accepted: true }));
  refresh();
}

export async function removeLine(jobId: string, lineId: string) {
  await changeLine(jobId, lineId, () => null);
  refresh();
}

// Profile
export async function confirmFact(id: string, yes: boolean) {
  db.confirmFact(id, yes);
  refresh();
}

export async function editFact(id: string, text: string) {
  if (text.trim()) db.editFact(id, text.trim());
  refresh();
}

export async function deleteFact(id: string) {
  db.deleteFact(id);
  refresh();
}

export async function addFact(form: FormData) {
  const text = field(form, "text");
  if (!text) return;
  let entryId = field(form, "entryId");
  if (entryId === "new") {
    const title = field(form, "title");
    const kind = field(form, "kind") as Kind;
    if (!title || !KINDS.includes(kind)) return;
    entryId = db.addEntry({ kind, title, org: field(form, "org"), location: field(form, "location"), dates: field(form, "dates") });
  } else if (!db.entries().some((e) => e.id === entryId)) return;
  db.addFact(entryId, text);
  refresh();
}

export async function saveContact(form: FormData) {
  const name = field(form, "name");
  if (!name) return;
  db.saveContact({ ...db.contact(), name, phone: field(form, "phone"), location: field(form, "location") });
  refresh();
}
