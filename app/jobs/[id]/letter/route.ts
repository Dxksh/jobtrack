import { makeDocument } from "@/lib/documents";
import { pdfDownload } from "@/lib/pdf";

export async function GET(_: Request, { params }: RouteContext<"/jobs/[id]/letter">) {
  const made = await makeDocument((await params).id, "letter");
  return made ? pdfDownload(made.pdf, made.name) : new Response("There is no cover letter for this job yet.", { status: 404 });
}
