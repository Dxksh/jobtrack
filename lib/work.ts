import { askClaude } from "./claude.ts";
import { mapLines, placedLines } from "./cv.ts";
import { today } from "./dates.ts";
import * as db from "./db.ts";
import { readLink } from "./posting.ts";
import { buildLetterPdf, buildPdf } from "./pdf.ts";
import {
  applyCuts, buildDoc, buildParagraphs, leftOutOf, undo, undoable, cvRequest, fitRequest, letterRequest, prepRequest, replyRequest, shortenReplyRequest, shortenRequest, suggestRequest,
  type CvReply, type FitReply, type LetterReply, type PrepNotes, type PrepReply, type ReplyReply, type ShortenReply, type SuggestReply,
} from "./prompts.ts";
import { refreshRegister } from "./register.ts";
import { lengthOf, overBy } from "./replies.ts";
import type { CvDoc, Job, Letter, Paragraph, Prep, Reply } from "./types.ts";

const SHORTEN_TRIES = 3;
/** Words to ask for in a letter. The second is only used if the first runs over a page. */
const LETTER_WORDS = [330, 240];

/** Runs slow work after the page has responded. The page watches `busy` and `error` for the outcome. */
function inBackground(jobId: string, busy: Exclude<Job["busy"], "">, work: () => Promise<void>) {
  if (db.job(jobId)?.busy !== "") return;
  db.updateJob(jobId, { busy, error: "" });
  work()
    .then(() => db.updateJob(jobId, { busy: "" }))
    .catch((e: Error) => {
      console.error(e);
      db.updateJob(jobId, { busy: "", error: e.message });
    });
}

export function checkFit(jobId: string) {
  inBackground(jobId, "fit", async () => {
    const job = db.job(jobId)!;
    const posting = job.posting || (await readLink(job.url));
    if (!job.posting) db.updateJob(jobId, { posting });
    const templates = db.templates();
    const { system, prompt, schema } = fitRequest(posting, db.entries(), db.facts(), templates, today());
    // An old or missing register is shown as such, so a failed download never stops the fit check.
    const [r] = await Promise.all([
      askClaude<FitReply>(system, prompt, schema),
      db.visa() ? refreshRegister().catch((e) => console.error(e)) : null,
    ]);
    db.updateJob(jobId, {
      title: r.title || "Untitled job", company: r.company, location: r.location,
      closes: /^\d{4}-\d\d-\d\d$/.test(r.closes) ? r.closes : "",
      fit: { verdict: r.verdict, catch: r.catch, wants: r.wants, templateId: r.template, visa: r.visa },
    });
    db.replaceQuestions(jobId, r.questions.map((q) => ({ text: q.question, hint: q.hint, entryId: q.entry })));
  });
}

async function fitToPage(posting: string, start: CvDoc) {
  const contact = db.contact();
  let doc = start;
  let built = await buildPdf(contact, doc);
  for (let i = 0; i < SHORTEN_TRIES && built.pages > 1; i++) {
    // Their own lines are only touched when undoing what was added hasn't been enough.
    const lastTry = i === SHORTEN_TRIES - 1;
    const { system, prompt, schema } = shortenRequest(posting, doc, built.linesOver, lastTry);
    doc = applyCuts(doc, await askClaude<ShortenReply>(system, prompt, schema), lastTry);
    built = await buildPdf(contact, doc);
  }
  const kept = new Set(placedLines(doc).map((p) => p.line.id));
  const cut = placedLines(start).filter((p) => p.line.was && !kept.has(p.line.id)).map((p) => p.line.was!);
  return { doc, pages: built.pages, cut };
}

/** Takes back as few changes as it can until the CV fits its page. The original fits, so this rarely needs anything more. */
async function undoToFit(original: CvDoc, start: CvDoc, worth: Map<string, number>): Promise<CvDoc> {
  const contact = db.contact();
  const fits = async (doc: CvDoc) => (await buildPdf(contact, doc)).pages === 1;
  let doc = start;
  if (await fits(doc)) return doc;
  for (;;) {
    const options = undoable(doc, worth).map((id) => undo(original, doc, id));
    if (!options.length) return doc;
    for (const option of options) if (await fits(option)) return option;
    doc = options[0];
  }
}

export function writeCv(jobId: string, templateId: string, note: string) {
  inBackground(jobId, "cv", async () => {
    const job = db.job(jobId)!;
    const template = db.templates().find((t) => t.id === templateId) ?? db.templates()[0];
    const entries = db.entries();
    const { system, prompt, schema } = cvRequest({ posting: job.posting, fit: job.fit, template, entries, facts: db.facts(), note });
    const { doc, leftOut, worth } = buildDoc(template, entries, await askClaude<CvReply>(system, prompt, schema), note);
    const undone = await undoToFit(template.doc, doc, worth);
    const fitted = await fitToPage(job.posting, undone);
    db.saveCv(jobId, { doc: fitted.doc, pages: fitted.pages, templateId: template.id, leftOut: undone === doc ? [...leftOut, ...fitted.cut] : leftOutOf(template.doc, fitted.doc) });
  });
}

export function shortenCv(jobId: string) {
  inBackground(jobId, "cv", async () => {
    const cv = db.cv(jobId)!;
    const fitted = await fitToPage(db.job(jobId)!.posting, cv.doc);
    db.saveCv(jobId, { ...cv, doc: fitted.doc, pages: fitted.pages, leftOut: [...cv.leftOut, ...fitted.cut] });
  });
}

/** Applies his own edit to one line, then recounts the pages. */
export async function changeLine(jobId: string, lineId: string, change: Parameters<typeof mapLines>[1]) {
  const cv = db.cv(jobId);
  if (!cv) return;
  const doc = mapLines(cv.doc, (l) => (l.id === lineId ? change(l) : l));
  const { pages } = await buildPdf(db.contact(), doc);
  db.saveCv(jobId, { ...cv, doc, pages });
}

export function writeLetter(jobId: string, a: { whyRole: string; whyCompany: string; note: string }) {
  inBackground(jobId, "letter", async () => {
    const job = db.job(jobId)!;
    const base = { ...a, posting: job.posting, title: job.title, company: job.company, entries: db.entries(), facts: db.facts() };
    const letter = { whyRole: a.whyRole, whyCompany: a.whyCompany, address: db.letter(jobId)?.address ?? "" };
    for (const words of LETTER_WORDS) {
      const { system, prompt, schema } = letterRequest({ ...base, words });
      const paragraphs = buildParagraphs(job.company, await askClaude<LetterReply>(system, prompt, schema));
      if ((await storeLetter(jobId, { ...letter, paragraphs })) === 1) return;
    }
  });
}

async function storeLetter(jobId: string, letter: Omit<Letter, "pages" | "updatedAt">): Promise<number> {
  const { pages } = await buildLetterPdf(db.contact(), db.job(jobId)!.title, { ...letter, pages: 0, updatedAt: "" });
  db.saveLetter(jobId, { ...letter, pages });
  return pages;
}

/** Applies his own edit to a letter, then recounts the pages. */
export async function changeLetter(jobId: string, change: (l: Letter) => Partial<Letter>) {
  const letter = db.letter(jobId);
  if (letter) await storeLetter(jobId, { ...letter, ...change(letter) });
}

export const changeParagraph = (jobId: string, id: string, change: (p: Paragraph) => Paragraph | null) =>
  changeLetter(jobId, (l) => ({ paragraphs: l.paragraphs.map((p) => (p.id === id ? change(p) : p)).filter((p) => p !== null) }));

const REPLY_SHORTEN_TRIES = 2;

/** Several answers can be written at once, so each keeps its own progress instead of using the job's. */
function replyInBackground(id: string, work: (r: Reply) => Promise<Partial<Reply>>) {
  const r = db.reply(id);
  if (!r || r.writing) return;
  db.updateReply(id, { writing: true, error: "" });
  work(r)
    .then((done) => db.updateReply(id, { ...done, writing: false }))
    .catch((e: Error) => {
      console.error(e);
      db.updateReply(id, { writing: false, error: e.message });
    });
}

async function fitLimit(r: Reply, text: string): Promise<string> {
  for (let i = 0; i < REPLY_SHORTEN_TRIES && overBy({ ...r, text }); i++) {
    const { system, prompt, schema } = shortenReplyRequest(r.question, text, r.limit, r.unit);
    const shorter = (await askClaude<{ answer: string }>(system, prompt, schema)).answer.trim();
    if (!shorter || lengthOf(shorter, r.unit) >= lengthOf(text, r.unit)) break;
    text = shorter;
  }
  return text;
}

export function writeReply(id: string) {
  replyInBackground(id, async (r) => {
    const job = db.job(r.jobId)!;
    const facts = db.facts();
    const { system, prompt, schema } = replyRequest({ ...r, posting: job.posting, title: job.title, company: job.company, entries: db.entries(), facts });
    const written = await askClaude<ReplyReply>(system, prompt, schema);
    if (!written.answer.trim()) throw new Error("Claude didn’t write an answer. Try again.");
    // A shortened answer that can't be had is no reason to lose the long one.
    const text = await fitLimit(r, written.answer.trim()).catch((e) => (console.error(e), written.answer.trim()));
    return { text, facts: written.facts, ask: written.ask.map((q) => q.trim()).filter(Boolean).slice(0, 2), accepted: false };
  });
}

export function shortenReply(id: string) {
  replyInBackground(id, async (r) => {
    const text = await fitLimit(r, r.text);
    // His "It's right" was for the old wording, so new wording is checked again.
    return text === r.text ? {} : { text, accepted: false };
  });
}

const clean = (n: PrepNotes) => ({
  open: n.open.trim(), points: n.points.map((p) => p.trim()).filter(Boolean), followUp: n.followUp.trim(), ask: n.ask.trim(), facts: n.facts, accepted: false,
});
const prepContext = (jobId: string) => {
  const job = db.job(jobId)!;
  return { posting: job.posting, title: job.title, company: job.company, entries: db.entries(), facts: db.facts() };
};

/** Runs work for some interview questions, then records how it went on each of them. */
function prepInBackground(ids: string[], work: () => Promise<void>) {
  for (const id of ids) db.updatePrep(id, { writing: true, error: "" });
  work().catch((e: Error) => {
    console.error(e);
    for (const id of ids) if (db.prep(id)?.writing) db.updatePrep(id, { writing: false, error: e.message });
  });
}

/** Drafts notes for several questions in one request, so the posting and profile are only sent once. */
export function draftPreps(jobId: string, ids: string[]) {
  const list = ids.map((id) => db.prep(id)).filter((p) => p !== null && !p.writing && p.question !== "") as Prep[];
  if (!list.length) return;
  prepInBackground(list.map((p) => p.id), async () => {
    const { system, prompt, schema } = prepRequest(prepContext(jobId), list);
    const { notes } = await askClaude<PrepReply>(system, prompt, schema);
    list.forEach((p, i) => {
      const n = notes.find((x) => x.n === i + 1);
      db.updatePrep(p.id, n ? { ...clean(n), writing: false } : { writing: false, error: "Claude missed this one. Try again." });
    });
  });
}

/** Asks for likely questions. `id` is an empty question that holds the place until they arrive. */
export function suggestPreps(jobId: string, id: string) {
  prepInBackground([id], async () => {
    const have = db.preps(jobId).map((p) => p.question).filter(Boolean);
    const { system, prompt, schema } = suggestRequest(prepContext(jobId), have);
    const { questions } = await askClaude<SuggestReply>(system, prompt, schema);
    if (!questions.length) throw new Error("Claude didn’t suggest any questions. Try again.");
    if (!db.prep(id)) return;
    db.addPreps(jobId, questions.map((q) => ({ ...clean(q), question: q.question.trim(), why: q.why.trim(), suggested: true })));
    db.deletePrep(id);
  });
}
