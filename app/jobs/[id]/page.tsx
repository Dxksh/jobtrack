import path from "node:path";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { addPosting, retryFit, startCv } from "@/app/actions";
import { AnswerList } from "@/components/answers";
import { Submit, Watch } from "@/components/bits";
import { CvEditor } from "@/components/cv-editor";
import { Details } from "@/components/details";
import { FitStep } from "@/components/fit-step";
import { NextStep, StagePicker } from "@/components/job-head";
import { LetterEditor, LetterForm } from "@/components/letter";
import { Prepare } from "@/components/prepare";
import { AskQuestion, Questions } from "@/components/questions";
import { prepFlags, replyFlags } from "@/lib/check";
import { longDay, today } from "@/lib/dates";
import * as db from "@/lib/db";
import { ratingOf } from "@/lib/find";
import { cvFlags, letterState, visaCheck } from "@/lib/overview";
import { drafted } from "@/lib/prep";
import { saveFolder } from "@/lib/save";
import { nextStep } from "@/lib/todo";
import type { Stage } from "@/lib/types";

const TABS = [["fit", "Fit"], ["cv", "CV"], ["letter", "Cover letter"], ["questions", "Questions"], ["prepare", "Prepare"], ["details", "Details"]] as const;
type Tab = (typeof TABS)[number][0];
/** Where a job opens, unless a link asks for a tab. */
const OPENS_ON: Record<Exclude<Stage, "To apply">, Tab> = { Applied: "details", Assessment: "prepare", Interview: "prepare", Offer: "details", Rejected: "details" };

export async function generateMetadata({ params }: PageProps<"/jobs/[id]">): Promise<Metadata> {
  return { title: db.job((await params).id)?.title || "New job" };
}

export default async function JobPage({ params, searchParams }: PageProps<"/jobs/[id]">) {
  const job = db.job((await params).id);
  if (!job) notFound();
  const { tab: asked, again } = await searchParams;
  const cv = db.cv(job.id);
  const facts = db.facts();
  const flagged = cv ? cvFlags(job, cv, facts) : {};
  const written = letterState(job);
  const tab: Tab = TABS.find(([id]) => id === asked)?.[0] ?? (job.stage !== "To apply" ? OPENS_ON[job.stage] : cv ? "cv" : "fit");
  const entries = db.entries();
  const questions = db.questions(job.id);
  const preps = db.preps(job.id);
  const todo = nextStep({ job, hasCv: !!cv, pages: cv?.pages ?? 0, flagged: Object.keys(flagged).length, openQuestions: questions.filter((q) => q.status === "open").length }, today());
  const replies = db.replies(job.id);
  const templates = db.templates();
  const folder = path.basename(saveFolder() ?? "");
  const closes = job.closes && `${job.closes < today() ? "Closed" : "Closes"} ${longDay(job.closes)}.`;
  const place = [job.company, job.location].filter(Boolean).join(", ");

  return (
    <>
      {(job.busy || replies.some((r) => r.writing) || preps.some((p) => p.writing)) && <Watch />}
      <div className="jobtop">
        <div className="jobhead">
          <div>
            <h1>{job.title || "New job"}</h1>
            <p>{[place && `${place}.`, closes].filter(Boolean).join(" ")}</p>
          </div>
          <StagePicker job={job} />
        </div>
        <NextStep job={job} step={todo} tab={tab} />
        <nav className="tabs" aria-label="Job">
          {TABS.map(([id, label]) => <Link key={id} href={`/jobs/${job.id}?tab=${id}`} aria-current={id === tab ? "page" : undefined}>{label}</Link>)}
        </nav>
      </div>

      {job.error && (tab === "fit" || tab === "cv" || tab === "letter") && (
        <div className="notice" role="alert">
          <p>{job.error}</p>
          {!job.fit && <form action={retryFit.bind(null, job.id)}><Submit className="plain">Try again</Submit></form>}
        </div>
      )}

      {tab === "fit" && (
        job.busy === "fit" ? <Working title="Reading the posting" detail="Claude is comparing it with your profile. This can take a minute." />
        : job.fit ? <FitStep job={job} fit={job.fit} questions={questions} entries={entries} templates={templates} hasCv={!!cv}
            visa={visaCheck(job)} visaSetAside={db.visaChoice(job.id).setAside} rating={ratingOf(job)} />
        : job.posting ? <Posting text={job.posting} />
        : <PastePosting id={job.id} url={job.url} />
      )}

      {tab === "cv" && (
        job.busy === "cv" ? <Working title="Writing your CV" detail="Claude matches the job to your CV, then words a few changes for you to choose from. This can take a minute." />
        : cv ? (
          <CvEditor
            jobId={job.id} cv={cv} flags={flagged} facts={facts} contact={db.contact()} templates={templates} folder={folder}
            openQuestions={questions.filter((q) => q.status === "open").length}
          />
        ) : (
          <section className="card narrow">
            <h2>No CV for this job yet</h2>
            {job.fit ? (
              <form action={startCv.bind(null, job.id)} className="row">
                <select name="templateId" aria-label="CV to start from" defaultValue={job.fit.templateId}>
                  {templates.map((t) => <option key={t.id} value={t.id}>{t.name} CV</option>)}
                </select>
                <Submit>Write my CV</Submit>
              </form>
            ) : <p className="sub">Check the fit first.</p>}
          </section>
        )
      )}

      {tab === "letter" && (
        job.busy === "letter" ? <Working title="Writing your cover letter" detail="Claude writes it, then the app makes the PDF. This can take a minute." />
        : written && !again ? <LetterEditor job={job} letter={written.letter} flags={written.flags} facts={facts} contact={db.contact()} folder={folder} />
        : <LetterForm job={job} letter={written?.letter ?? null} />
      )}

      {tab === "questions" && (
        <div className="cols">
          <section>
            <h2>On the application form</h2>
            <Questions replies={replies.map((r) => ({ reply: r, problems: replyFlags(r, job, facts, entries) }))} facts={facts} answers={db.answers()} />
          </section>
          <div>
            <AskQuestion jobId={job.id} />
            <section className="card">
              <h2>Saved answers</h2>
              <AnswerList answers={db.answers()} companies={db.jobs().map((j) => j.company)} company={job.company} />
            </section>
          </div>
        </div>
      )}

      {tab === "prepare" && <Prepare jobId={job.id} items={preps.map((p) => ({ prep: p, problems: drafted(p) ? prepFlags(p, job, facts, entries) : [] }))} facts={facts} />}

      {tab === "details" && <Details job={job} />}
    </>
  );
}

function Working({ title, detail }: { title: string; detail: string }) {
  return <section className="card working" role="status"><h2>{title}</h2><p className="sub">{detail} You can leave this page and come back.</p></section>;
}

/** Shown when the app couldn't read the link. */
function PastePosting({ id, url }: { id: string; url: string }) {
  return (
    <form action={addPosting.bind(null, id)} className="card narrow">
      <h2><label htmlFor="posting">Paste the job description</label></h2>
      <p className="sub">Your link is saved with the job. <a href={url} target="_blank" rel="noreferrer">Open the posting</a></p>
      <textarea id="posting" name="posting" rows={10} required />
      <Submit>Check the fit</Submit>
    </form>
  );
}

function Posting({ text }: { text: string }) {
  return <section className="card"><h2>The posting</h2><p className="posting">{text}</p></section>;
}
