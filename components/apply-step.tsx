import Link from "next/link";
import { deleteJob, markAssessed, saveDetails, setStage } from "@/app/actions";
import { day } from "@/lib/dates";
import type { Answer, Fact, Job, Reply } from "@/lib/types";
import { AnswerList } from "./answers";
import { ConfirmButton, Submit } from "./bits";
import { Questions } from "./questions";
import { SavePdf } from "./save-pdf";

const length = (pages: number) => (pages === 1 ? "One page" : `Runs to ${pages} pages`);
const toCheck = (n: number, what: string) => n > 0 && <b className="bad">{n} {what}{n === 1 ? "" : "s"} to check</b>;

export function ApplyStep({ job, hasCv, flagged, pages, letter, answers, companies, folder, replies, facts }: {
  job: Job; hasCv: boolean; flagged: number; pages: number;
  letter: { pages: number; flagged: number } | null; answers: Answer[]; companies: string[]; folder: string;
  replies: { reply: Reply; problems: string[] }[]; facts: Fact[];
}) {
  const move = (stage: string, label: string, className = "plain") => (
    <form action={setStage.bind(null, job.id, stage)}><Submit className={className}>{label}</Submit></form>
  );
  const toApply = job.stage === "To apply";

  return (
    <div className="two">
      <section>
        <h2>{toApply ? "Send it" : `Stage: ${job.stage}`}</h2>
        {toApply && <p className="lead">{folder ? "Save" : "Download"} what they ask for, then apply on the company’s own site. Come back and mark it as applied.</p>}
        <ul className="docs">
          <li>
            <div><b>CV</b><p>{hasCv ? <>{length(pages)} {toCheck(flagged, "line")}</> : "Not written yet"}</p></div>
            {hasCv ? (
              <div className="row">
                {(pages > 1 || flagged > 0) && <Link className="plain" href={`/jobs/${job.id}?step=cv`}>Open</Link>}
                <SavePdf jobId={job.id} kind="cv" folder={folder} className={toApply ? "primary" : "plain"} anyway={pages > 1 || flagged > 0} />
              </div>
            ) : <Link className="plain" href={`/jobs/${job.id}?step=cv`}>Write a CV first</Link>}
          </li>
          <li>
            <div><b>Cover letter</b><p>{letter ? <>{length(letter.pages)} {toCheck(letter.flagged, "paragraph")}</> : job.busy === "letter" ? "Being written now" : "Optional"}</p></div>
            {letter ? (
              <div className="row">
                <Link className="plain" href={`/jobs/${job.id}?step=letter`}>Open</Link>
                <SavePdf jobId={job.id} kind="letter" folder={folder} className={toApply ? "primary" : "plain"} anyway={letter.pages > 1 || letter.flagged > 0} />
              </div>
            ) : <Link className="plain" href={`/jobs/${job.id}?step=letter`}>{job.busy === "letter" ? "Open" : "Write a cover letter"}</Link>}
          </li>
        </ul>
        <div className="row">
          {job.url && <a className="plain" href={job.url} target="_blank" rel="noreferrer">Open the posting</a>}
          {toApply && move("Applied", "Mark as applied")}
        </div>
        {job.stage === "Assessment" && (
          <>
            <h2 className="gap">Your assessment</h2>
            {job.assessedOn ? <p className="sub">Done {day(job.assessedOn)}.</p> : (
              <>
                <p className="lead">{job.assessBy ? `It’s due ${day(job.assessBy)}.` : "Add the deadline in the details if there is one."}</p>
                <form action={markAssessed.bind(null, job.id)}><Submit className="plain">I’ve done it</Submit></form>
              </>
            )}
          </>
        )}
        {["Applied", "Assessment", "Interview"].includes(job.stage) && (
          <>
            <h2 className="gap">Did they reply?</h2>
            <div className="row">
              {job.stage === "Applied" && move("Assessment", "Got an assessment")}
              {job.stage !== "Interview" && move("Interview", "Got an interview")}
              {move("Offer", "Got an offer")}
              {move("Rejected", "Rejected")}
            </div>
          </>
        )}
        {["To apply", "Applied", "Assessment"].includes(job.stage) && (
          <>
            <h2 className="gap">Application questions</h2>
            <Questions jobId={job.id} replies={replies} facts={facts} answers={answers} />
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
          <label>Assessment due<input type="date" name="assessBy" defaultValue={job.assessBy} /></label>
          <label>Interview<input type="datetime-local" name="interviewAt" defaultValue={job.interviewAt} /></label>
          <label className="wide">Notes<textarea name="notes" rows={5} defaultValue={job.notes} /></label>
          <Submit>Save details</Submit>
        </form>
        <div className="gap"><ConfirmButton label="Delete this job" confirm="Delete the job, its CV and its letter" action={deleteJob.bind(null, job.id)} /></div>
      </section>
    </div>
  );
}
