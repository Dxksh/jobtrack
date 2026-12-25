import type { Metadata } from "next";
import { addJob } from "@/app/actions";
import { Submit } from "@/components/bits";

export const metadata: Metadata = { title: "Add a job" };

export default function AddJob() {
  return (
    <>
      <h1>Add a job</h1>
      <form className="card narrow" action={addJob}>
        <h2><label htmlFor="posting">Paste a link to the job, or the whole job description</label></h2>
        <textarea id="posting" name="posting" rows={10} required />
        <p className="sub">Claude compares it with your profile. This can take a minute, and you can leave the page and come back.</p>
        <Submit>Check the fit</Submit>
      </form>
    </>
  );
}
