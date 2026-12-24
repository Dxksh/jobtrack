"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { today } from "@/lib/dates";
import * as db from "@/lib/db";
import { makeDocument, type Document } from "@/lib/documents";
import type { Draft } from "@/lib/answers";
import { asLink } from "@/lib/posting";
import { refreshRegister, register } from "@/lib/register";
import { reveal, saveFolder, saveNew } from "@/lib/save";
import type { Sponsor } from "@/lib/sponsors";
import { KINDS, STAGES, type Kind, type Stage } from "@/lib/types";
import { changeLetter, changeLine, changeParagraph, checkFit, shortenCv, shortenReply, writeCv, writeLetter, writeReply } from "@/lib/work";

const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
const refresh = () => revalidatePath("/", "layout");

// Jobs
export async function addJob(form: FormData) {
  const posting = field(form, "posting");
  if (!posting) return;
  const link = asLink(posting);
  const id = link ? db.addJob("", link) : db.addJob(posting);
  checkFit(id);
  redirect(`/jobs/${id}?step=fit`);
}

/** For a link the app couldn't read: he pastes the description and the link stays on the job. */
export async function addPosting(id: string, form: FormData) {
  const posting = field(form, "posting");
  if (!posting || db.job(id)?.busy) return;
  db.updateJob(id, { posting });
  checkFit(id);
  refresh();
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

export async function markAssessed(id: string) {
  db.updateJob(id, { assessedOn: today() });
  refresh();
}

/** Saves a finished PDF into the chosen folder. Returns its name, or null when it couldn't be saved. */
export async function savePdf(id: string, kind: Document): Promise<string | null> {
  const folder = saveFolder();
  if (!folder) return null;
  try {
    const made = await makeDocument(id, kind === "letter" ? "letter" : "cv");
    return made && (await saveNew(folder, made.name, made.pdf));
  } catch (e) {
    console.error(e);
    return null;
  }
}

export async function showSaved(file: string) {
  await reveal(file).catch((e) => console.error(e));
}

export async function saveDetails(id: string, form: FormData) {
  const assessBy = field(form, "assessBy");
  const url = field(form, "url");
  // A register entry he picked belongs to the old company name.
  if (field(form, "company") !== db.job(id)?.company) db.saveVisaChoice(id, { sponsor: null, noneOfThese: false });
  db.updateJob(id, {
    title: field(form, "title") || "Untitled job",
    company: field(form, "company"),
    closes: field(form, "closes"),
    url: /^https?:\/\//i.test(url) ? url : url && !url.includes(":") ? `https://${url}` : "",
    appliedOn: field(form, "appliedOn"),
    interviewAt: field(form, "interviewAt"),
    assessBy,
    // A new deadline means there is another assessment to do.
    ...(assessBy && assessBy !== db.job(id)?.assessBy ? { assessedOn: "" } : {}),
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

// Visa check
export async function setVisaAside(jobId: string, setAside: boolean) {
  db.saveVisaChoice(jobId, { setAside });
  refresh();
}

/** Null means none of the suggested names are this company. */
export async function pickSponsor(jobId: string, picked: Sponsor | null) {
  const sponsor = picked && (register()?.sponsors.find((s) => s.name === picked.name && s.town === picked.town) ?? null);
  db.saveVisaChoice(jobId, { sponsor, noneOfThese: !sponsor });
  refresh();
}

export async function downloadRegister() {
  await refreshRegister();
  refresh();
}

export async function saveVisa(form: FormData) {
  const ends = field(form, "ends");
  db.saveVisa({ name: field(form, "name"), ends: /^\d{4}-\d\d-\d\d$/.test(ends) ? ends : "" });
  refresh();
}

// Cover letter
export async function startLetter(id: string, form: FormData) {
  writeLetter(id, { whyRole: field(form, "whyRole"), whyCompany: field(form, "whyCompany"), note: field(form, "note") });
  redirect(`/jobs/${id}?step=letter`);
}

export async function editParagraph(jobId: string, id: string, text: string) {
  if (!text.trim()) return;
  await changeParagraph(jobId, id, (p) => ({ ...p, text: text.trim(), accepted: false }));
  refresh();
}

export async function acceptParagraph(jobId: string, id: string) {
  await changeParagraph(jobId, id, (p) => ({ ...p, accepted: true }));
  refresh();
}

export async function removeParagraph(jobId: string, id: string) {
  await changeParagraph(jobId, id, () => null);
  refresh();
}

export async function saveAddress(jobId: string, address: string) {
  await changeLetter(jobId, () => ({ address: address.trim() }));
  refresh();
}

// Application questions
export async function askQuestion(jobId: string, form: FormData) {
  const question = field(form, "question");
  if (!question || !db.job(jobId)) return;
  const id = db.addReply(jobId, {
    question, limit: Math.max(0, Math.floor(Number(field(form, "limit")) || 0)), unit: field(form, "unit") === "characters" ? "characters" : "words",
    notes: field(form, "notes"), text: "", facts: [], ask: [], accepted: false, writing: false, error: "",
  });
  writeReply(id);
  refresh();
}

export async function rewriteReply(id: string, notes: string) {
  if (db.reply(id)?.writing !== false) return;
  db.updateReply(id, { notes: notes.trim() });
  writeReply(id);
  refresh();
}

export async function cutReply(id: string) {
  shortenReply(id);
  refresh();
}

export async function editReply(id: string, text: string) {
  if (text.trim() && db.reply(id)?.writing === false) db.updateReply(id, { text: text.trim(), accepted: false });
  refresh();
}

export async function acceptReply(id: string) {
  db.updateReply(id, { accepted: true });
  refresh();
}

export async function keepReply(id: string) {
  const r = db.reply(id);
  if (r?.text) db.addAnswers([{ question: r.question, answer: r.text }]);
  refresh();
}

export async function deleteReply(id: string) {
  db.deleteReply(id);
  refresh();
}

// Saved answers
export async function addAnswers(drafts: Draft[]) {
  const list = drafts.map((d) => ({ question: d.question.trim(), answer: d.answer.trim() })).filter((d) => d.question && d.answer);
  db.addAnswers(list);
  refresh();
}

export async function editAnswer(id: string, question: string, answer: string) {
  if (question.trim() && answer.trim()) db.editAnswer({ id, question: question.trim(), answer: answer.trim() });
  refresh();
}

export async function deleteAnswer(id: string) {
  db.deleteAnswer(id);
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
