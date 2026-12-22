import * as db from "@/lib/db";
import { buildPdf, pdfDownload } from "@/lib/pdf";

export async function GET(_: Request, { params }: RouteContext<"/jobs/[id]/pdf">) {
  const { id } = await params;
  const job = db.job(id);
  const cv = db.cv(id);
  if (!job || !cv) return new Response("There is no CV for this job yet.", { status: 404 });
  const contact = db.contact();
  const { pdf } = await buildPdf(contact, cv.doc);
  return pdfDownload(pdf, `${contact.name} CV${job.company ? ` - ${job.company}` : ""}`);
}
