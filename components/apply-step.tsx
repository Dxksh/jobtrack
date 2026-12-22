import Link from "next/link";
import { deleteJob, saveDetails, setStage } from "@/app/actions";
import type { Job } from "@/lib/types";
import { ConfirmButton, Submit } from "./bits";

export function ApplyStep({ job, hasCv, flagged, pages }: { job: Job; hasCv: boolean; flagged: number; pages: number }) {
  const move = (stage: string, label: string, className = "plain") => (
    <form action={setStage.bind(null, job.id, stage)}><Submit className={className}>{label}</Submit></form>
  );
  const warning = [
    pages > 1 && `Your CV runs to ${pages} pages.`,
    flagged > 0 && `${flagged} ${flagged === 1 ? "line on your CV still needs" : "lines on your CV still need"} checking.`,
  ].filter(Boolean).join(" ");

  return (
    <div className="two">
      <section>
        <h2>{job.stage === "To apply" ? "Send it" : `Stage: ${job.stage}`}</h2>
        {job.stage === "To apply" && <p className="lead">Download your CV, then apply on the company’s own site. Come back and mark it as applied.</p>}
        {hasCv && warning && <p className="notice"><span>{warning} <Link href={`/jobs/${job.id}?step=cv`}>Open CV</Link></span></p>}
        <div className="row">
          {hasCv
            ? <a className={job.stage === "To apply" ? "primary" : "plain"} href={`/jobs/${job.id}/pdf`}>{warning ? "Download PDF anyway" : "Download PDF"}</a>
            : <Link className="plain" href={`/jobs/${job.id}?step=cv`}>Write a CV first</Link>}
          {job.url && <a className="plain" href={job.url} target="_blank" rel="noreferrer">Open the posting</a>}
          {job.stage === "To apply" && move("Applied", "Mark as applied")}
        </div>
        {(job.stage === "Applied" || job.stage === "Interview") && (
          <>
            <h2 className="gap">Did they reply?</h2>
            <div className="row">
              {job.stage === "Applied" && move("Interview", "Got an interview")}
              {move("Offer", "Got an offer")}
              {move("Rejected", "Rejected")}
            </div>
          </>
        )}
      </section>
      <section>
        <h2>Details</h2>
        <form action={saveDetails.bind(null, job.id)} className="details" key={job.updatedAt + job.stage}>
          <label>Job<input name="title" defaultValue={job.title} /></label>
          <label>Company<input name="company" defaultValue={job.company} /></label>
          <label className="wide">Link to the posting<input name="url" defaultValue={job.url} placeholder="https://" /></label>
          <label>Closing date<input type="date" name="closes" defaultValue={job.closes} /></label>
          <label>Applied on<input type="date" name="appliedOn" defaultValue={job.appliedOn} /></label>
          <label className="wide">Interview<input type="datetime-local" name="interviewAt" defaultValue={job.interviewAt} /></label>
          <label className="wide">Notes<textarea name="notes" rows={5} defaultValue={job.notes} /></label>
          <Submit>Save details</Submit>
        </form>
        <div className="gap"><ConfirmButton label="Delete this job" confirm="Delete the job and its CV" action={deleteJob.bind(null, job.id)} /></div>
      </section>
    </div>
  );
}
