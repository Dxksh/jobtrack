import { deleteJob, saveDetails } from "@/app/actions";
import type { Job } from "@/lib/types";
import { ConfirmButton, Submit } from "./bits";

export function Details({ job }: { job: Job }) {
  return (
    <form action={saveDetails.bind(null, job.id)} className="card details narrow" key={[job.title, job.company, job.url, job.closes, job.appliedOn, job.notes].join("\n")}>
      <label>Job<input name="title" defaultValue={job.title} /></label>
      <label>Company<input name="company" defaultValue={job.company} /></label>
      <label className="wide">Link to the posting<input name="url" defaultValue={job.url} placeholder="https://" /></label>
      <label>Closing date<input type="date" name="closes" defaultValue={job.closes} /></label>
      <label>Applied on<input type="date" name="appliedOn" defaultValue={job.appliedOn} /></label>
      <label className="wide">Notes<textarea name="notes" rows={6} defaultValue={job.notes} /></label>
      <div className="wide ends">
        <Submit>Save details</Submit>
        <ConfirmButton className="plain danger" label="Delete this job" confirm="Delete the job and everything written for it" action={deleteJob.bind(null, job.id)} />
      </div>
    </form>
  );
}
