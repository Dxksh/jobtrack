import type { Metadata } from "next";
import { ApplicationsTable } from "@/components/applications-table";
import { today } from "@/lib/dates";
import * as db from "@/lib/db";
import { STAGES } from "@/lib/types";

export const metadata: Metadata = { title: "Applications" };

export default async function Applications({ searchParams }: PageProps<"/applications">) {
  const { stage } = await searchParams;
  const cvs = db.cvs();
  const templates = db.templates();
  const rows = db.jobs().map((j) => ({
    id: j.id, title: j.title || "New job", company: j.company, stage: j.stage, updated: j.updatedAt,
    closes: j.closes, assessBy: j.assessBy, assessedOn: j.assessedOn, interviewAt: j.interviewAt,
    applied: j.stage === "To apply" ? "" : j.appliedOn,
    cv: templates.find((t) => t.id === cvs.get(j.id)?.templateId)?.name ?? "",
  }));
  const initial = STAGES.find((s) => s === stage) ?? "";
  const sent = rows.filter((r) => r.stage !== "To apply").length;
  return (
    <>
      <div className="title">
        <h1>Applications</h1>
        {rows.length > 0 && <p>{rows.length === 1 ? `1 job, ${sent ? "sent" : "not sent yet"}` : `${rows.length} jobs, ${sent} of them sent`}</p>}
      </div>
      <ApplicationsTable key={initial} rows={rows} today={today()} cvNames={templates.map((t) => t.name)} initialStage={initial} />
    </>
  );
}
