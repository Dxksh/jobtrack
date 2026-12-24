import * as db from "./db.ts";
import { buildLetterPdf, buildPdf } from "./pdf.ts";

export type Document = "cv" | "letter";

/** The finished PDF for a job and what to call it, or null when it hasn't been written. */
export async function makeDocument(jobId: string, kind: Document): Promise<{ pdf: Buffer; name: string } | null> {
  const job = db.job(jobId);
  if (!job) return null;
  const contact = db.contact();
  const name = (what: string) => `${contact.name} ${what}${job.company ? ` - ${job.company}` : ""}`;
  if (kind === "cv") {
    const cv = db.cv(jobId);
    return cv && { pdf: (await buildPdf(contact, cv.doc)).pdf, name: name("CV") };
  }
  const letter = db.letter(jobId);
  return letter && { pdf: (await buildLetterPdf(contact, job.title, letter)).pdf, name: name("Cover Letter") };
}
