import * as db from "@/lib/db";
import { buildLetterPdf, pdfDownload } from "@/lib/pdf";

export async function GET(_: Request, { params }: RouteContext<"/jobs/[id]/letter">) {
  const { id } = await params;
  const job = db.job(id);
  const letter = db.letter(id);
  if (!job || !letter) return new Response("There is no cover letter for this job yet.", { status: 404 });
  const contact = db.contact();
  const { pdf } = await buildLetterPdf(contact, job.title, letter);
  return pdfDownload(pdf, `${contact.name} Cover Letter${job.company ? ` - ${job.company}` : ""}`);
}
