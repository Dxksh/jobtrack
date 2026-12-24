import path from "node:path";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { addPosting, retryFit, startCv } from "@/app/actions";
import { ApplyStep } from "@/components/apply-step";
import { Submit, Watch } from "@/components/bits";
import { CvEditor } from "@/components/cv-editor";
import { FitStep } from "@/components/fit-step";
import { LetterEditor, LetterForm } from "@/components/letter";
import { replyFlags } from "@/lib/check";
import { day, today } from "@/lib/dates";
import * as db from "@/lib/db";
import { cvFlags, letterState, visaCheck } from "@/lib/overview";
import { saveFolder } from "@/lib/save";

const STEPS = [["fit", "1. Check the fit"], ["cv", "2. Finish the CV"], ["apply", "3. Apply"]] as const;

export async function generateMetadata({ params }: PageProps<"/jobs/[id]">): Promise<Metadata> {
  return { title: db.job((await params).id)?.title || "New job" };
}

export default async function JobPage({ params, searchParams }: PageProps<"/jobs/[id]">) {
  const job = db.job((await params).id);
  if (!job) notFound();
  const { step: asked, again } = await searchParams;
  const cv = db.cv(job.id);
  const facts = db.facts();
  const flagged = cv ? cvFlags(job, cv, facts) : {};
  const written = letterState(job);
  // The letter is optional, so it opens from step 3 instead of having a step of its own.
  const step = asked === "letter" ? "letter" : STEPS.find(([id]) => id === asked)?.[0] ?? (job.stage !== "To apply" ? "apply" : cv ? "cv" : "fit");
  const replies = db.replies(job.id);
  const templates = db.templates();
  const folder = path.basename(saveFolder() ?? "");
  const closes = job.closes && `${job.closes < today() ? "Closed" : "Closes"} ${day(job.closes)}.`;
  const place = [job.company, job.location].filter(Boolean).join(", ");

  return (
    <>
      {(job.busy || replies.some((r) => r.writing)) && <Watch />}
      <h1>{job.title || "New job"}</h1>
      <p className="sub">{[place && `${place}.`, closes].filter(Boolean).join(" ")}</p>
      <nav className="steps" aria-label="Steps">
        {STEPS.map(([id, label]) => (
          <Link key={id} href={`/jobs/${job.id}?step=${id}`} aria-current={id === (step === "letter" ? "apply" : step) ? "step" : undefined}>{label}</Link>
        ))}
      </nav>

      {job.error && step !== "apply" && (
        <div className="notice" role="alert">
          <p>{job.error}</p>
          {!job.fit && <form action={retryFit.bind(null, job.id)}><Submit className="plain">Try again</Submit></form>}
        </div>
      )}

      {step === "fit" && (
        job.busy === "fit" ? <Working title="Reading the posting" detail="Claude is comparing it with your profile. This can take a minute." />
        : job.fit ? <FitStep job={job} fit={job.fit} questions={db.questions(job.id)} entries={db.entries()} templates={templates} hasCv={!!cv}
            visa={visaCheck(job)} visaSetAside={db.visaChoice(job.id).setAside} />
        : job.posting ? <Posting text={job.posting} />
        : <PastePosting id={job.id} url={job.url} />
      )}

      {step === "cv" && (
        job.busy === "cv" ? <Working title="Writing your CV" detail="Claude writes it, then the app makes the PDF and trims it to one page. This can take a couple of minutes." />
        : cv ? (
          <CvEditor
            jobId={job.id} cv={cv} flags={flagged} facts={facts} contact={db.contact()} templates={templates}
          />
        ) : (
          <div className="narrow">
            <h2>No CV for this job yet</h2>
            {job.fit ? (
              <form action={startCv.bind(null, job.id)} className="row">
                <select className="plain" name="templateId" aria-label="CV to start from" defaultValue={job.fit.templateId}>
                  {templates.map((t) => <option key={t.id} value={t.id}>{t.name} CV</option>)}
                </select>
                <Submit>Write my CV</Submit>
              </form>
            ) : <p className="sub">Check the fit first.</p>}
          </div>
        )
      )}

      {step === "letter" && (
        <>
          <p className="back"><Link href={`/jobs/${job.id}?step=apply`}>Back to Apply</Link></p>
          {job.busy === "letter" ? <Working title="Writing your cover letter" detail="Claude writes it, then the app makes the PDF. This can take a minute." />
            : written && !again ? <LetterEditor job={job} letter={written.letter} flags={written.flags} facts={facts} contact={db.contact()} folder={folder} />
            : <LetterForm job={job} letter={written?.letter ?? null} />}
        </>
      )}

      {step === "apply" && (
        <ApplyStep
          job={job} hasCv={!!cv} flagged={Object.keys(flagged).length} pages={cv?.pages ?? 0}
          letter={written && { pages: written.letter.pages, flagged: Object.keys(written.flags).length }}
          answers={db.answers()} companies={db.jobs().map((j) => j.company)} folder={folder}
          replies={replies.map((r) => ({ reply: r, problems: replyFlags(r, job, facts, db.entries()) }))} facts={facts}
        />
      )}
    </>
  );
}

function Working({ title, detail }: { title: string; detail: string }) {
  return <div className="working" role="status"><h2>{title}</h2><p className="sub">{detail} You can leave this page and come back.</p></div>;
}

/** Shown when the app couldn't read the link. */
function PastePosting({ id, url }: { id: string; url: string }) {
  return (
    <section className="narrow">
      <h2><label htmlFor="posting">Paste the job description</label></h2>
      <p className="sub">Your link is saved with the job. <a href={url} target="_blank" rel="noreferrer">Open the posting</a></p>
      <form action={addPosting.bind(null, id)} className="rewrite">
        <textarea id="posting" name="posting" rows={10} required />
        <Submit>Check the fit</Submit>
      </form>
    </section>
  );
}

function Posting({ text }: { text: string }) {
  return <section className="narrow"><h2>The posting</h2><p className="posting">{text}</p></section>;
}
