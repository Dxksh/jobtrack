import * as db from "@/lib/db";
import { buildPdf } from "@/lib/pdf";

export async function GET(_: Request, { params }: RouteContext<"/jobs/[id]/pdf">) {
  const { id } = await params;
  const job = db.job(id);
  const cv = db.cv(id);
  if (!job || !cv) return new Response("There is no CV for this job yet.", { status: 404 });
  const contact = db.contact();
  const name = `${contact.name} CV${job.company ? ` - ${job.company}` : ""}`.replace(/[\\/:*?"<>|\r\n]/g, "");
  const { pdf } = await buildPdf(contact, cv.doc);
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${name.replace(/[^\x20-\x7e]/g, "")}.pdf"; filename*=UTF-8''${encodeURIComponent(name)}.pdf`,
      "Cache-Control": "no-store",
    },
  });
}
