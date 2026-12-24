import { makeDocument } from "@/lib/documents";
import { pdfDownload } from "@/lib/pdf";

export async function GET(_: Request, { params }: RouteContext<"/jobs/[id]/pdf">) {
  const made = await makeDocument((await params).id, "cv");
  return made ? pdfDownload(made.pdf, made.name) : new Response("There is no CV for this job yet.", { status: 404 });
}
