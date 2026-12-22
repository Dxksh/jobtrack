import Link from "next/link";
import { deleteJob, saveDetails, setStage } from "@/app/actions";
import type { Answer, Job } from "@/lib/types";
import { AnswerList } from "./answers";
import { ConfirmButton, Submit } from "./bits";

const length = (pages: number) => (pages === 1 ? "One page" : `Runs to ${pages} pages`);
const toCheck = (n: number, what: string) => n > 0 && <b className="bad">{n} {what}{n === 1 ? "" : "s"} to check</b>;

export function ApplyStep({ job, hasCv, flagged, pages, letter, answers, companies }: {
  job: Job; hasCv: boolean; flagged: number; pages: number;
  letter: { pages: number; flagged: number } | null; answers: Answer[]; companies: string[];
}) {
  const move = (stage: string, label: string, className = "plain") => (
    <form action={setStage.bind(null, job.id, stage)}><Submit className={className}>{label}</Submit></form>
  );
  const toApply = job.stage === "To apply";

  return (
    <div className="two">
      <section>
        <h2>{toApply ? "Send it" : `Stage: ${job.stage}`}</h2>
        {toApply && <p className="lead">Download what they ask for, then apply on the company’s own site. Come back and mark it as applied.</p>}
        <ul className="docs">
          <li>
            <div><b>CV</b><p>{hasCv ? <>{length(pages)} {toCheck(flagged, "line")}</> : "Not written yet"}</p></div>
            {hasCv ? (
              <div className="row">
                {(pages > 1 || flagged > 0) && <Link className="plain" href={`/jobs/${job.id}?step=cv`}>Open</Link>}
                <a className={toApply ? "primary" : "plain"} href={`/jobs/${job.id}/pdf`}>{pages > 1 || flagged ? "Download PDF anyway" : "Download PDF"}</a>
              </div>
            ) : <Link className="plain" href={`/jobs/${job.id}?step=cv`}>Write a CV first</Link>}
          </li>
          <li>
            <div><b>Cover letter</b><p>{letter ? <>{length(letter.pages)} {toCheck(letter.flagged, "paragraph")}</> : job.busy === "letter" ? "Being written now" : "Optional"}</p></div>
            {letter ? (
              <div className="row">
                <Link className="plain" href={`/jobs/${job.id}?step=letter`}>Open</Link>
                <a className={toApply ? "primary" : "plain"} href={`/jobs/${job.id}/letter`}>{letter.pages > 1 || letter.flagged ? "Download PDF anyway" : "Download PDF"}</a>
              </div>
            ) : <Link className="plain" href={`/jobs/${job.id}?step=letter`}>{job.busy === "letter" ? "Open" : "Write a cover letter"}</Link>}
          </li>
        </ul>
        <div className="row">
          {job.url && <a className="plain" href={job.url} target="_blank" rel="noreferrer">Open the posting</a>}
          {toApply && move("Applied", "Mark as applied")}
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
        {(toApply || job.stage === "Applied") && (
          <>
            <h2 className="gap">Saved answers</h2>
            <AnswerList answers={answers} companies={companies} company={job.company} />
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
        <div className="gap"><ConfirmButton label="Delete this job" confirm="Delete the job, its CV and its letter" action={deleteJob.bind(null, job.id)} /></div>
      </section>
    </div>
  );
}
