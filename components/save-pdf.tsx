"use client";

import { useState, useTransition } from "react";
import { savePdf, showSaved } from "@/app/actions";
import type { Document } from "@/lib/documents";

/** Saves a PDF into the chosen folder, or downloads it when no folder is set. */
export function SavePdf({ jobId, kind, folder, className, anyway = false }: {
  jobId: string; kind: Document; folder: string; className: string; anyway?: boolean;
}) {
  const [saved, setSaved] = useState("");
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  const link = `/jobs/${jobId}/${kind === "cv" ? "pdf" : "letter"}`;
  const label = (verb: string) => `${verb} PDF${anyway ? " anyway" : ""}`;
  if (!folder) return <a className={className} href={link}>{label("Download")}</a>;

  const save = () =>
    start(async () => {
      setFailed(false);
      const file = await savePdf(jobId, kind).catch(() => null);
      setSaved(file ?? "");
      setFailed(!file);
    });
  return (
    <>
      <button type="button" className={className} disabled={pending} onClick={save}>{pending ? "Saving" : label("Save")}</button>
      {saved && <p className="saved" role="status">Saved in {folder} as “{saved}”. <button type="button" className="text" onClick={() => start(() => showSaved(saved))}>Show in Finder</button></p>}
      {failed && <p className="saved bad" role="alert">It couldn’t be saved in {folder}. <a href={link}>Download it</a> instead.</p>}
    </>
  );
}
