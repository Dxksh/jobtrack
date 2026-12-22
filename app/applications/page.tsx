import type { Metadata } from "next";
import { ApplicationsTable } from "@/components/applications-table";
import * as db from "@/lib/db";
import { STAGES } from "@/lib/types";

export const metadata: Metadata = { title: "Applications" };

export default async function Applications({ searchParams }: PageProps<"/applications">) {
  const { stage } = await searchParams;
  const cvs = db.cvs();
  const templates = db.templates();
  const rows = db.jobs().map((j) => ({
    id: j.id, title: j.title || "New job", company: j.company, stage: j.stage, updated: j.updatedAt,
    applied: j.stage === "To apply" ? "" : j.appliedOn,
    cv: templates.find((t) => t.id === cvs.get(j.id)?.templateId)?.name ?? "",
  }));
  const initial = STAGES.find((s) => s === stage) ?? "";
  return (
    <>
      <h1 className="page">Applications</h1>
      <ApplicationsTable key={initial} rows={rows} cvNames={templates.map((t) => t.name)} initialStage={initial} />
    </>
  );
}
