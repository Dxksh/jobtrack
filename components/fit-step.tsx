import { answerQuestion, declineQuestion, startCv } from "@/app/actions";
import type { Entry, Fit, Job, Match, Question, Template } from "@/lib/types";
import type { VisaView } from "@/lib/visa";
import { Submit } from "./bits";
import { VisaCheck } from "./visa-check";

const MATCH: Record<Match, string> = { yes: "You have this", partly: "Partly", unconfirmed: "Not confirmed yet", no: "Gap" };

export function FitStep({ job, fit, questions, entries, templates, hasCv, visa, visaSetAside }: {
  job: Job; fit: Fit; questions: Question[]; entries: Entry[]; templates: Template[]; hasCv: boolean;
  visa: VisaView | null; visaSetAside: boolean;
}) {
  const open = questions.filter((q) => q.status === "open");
  const saved = questions.filter((q) => q.status === "saved").length;
  return (
    <>
      <p className="verdict">{fit.verdict}</p>
      {fit.catch && <p className="notice"><span><b>Check before applying:</b> {fit.catch}</span></p>}
      {visa && <VisaCheck jobId={job.id} view={visa} setAside={visaSetAside} />}
      <div className="two">
        <section>
          <h2>What they want</h2>
          <ul className="needs">
            {fit.wants.map((w) => (
              <li key={w.need}>
                <div><b>{w.need}</b><span className={`match ${w.match}`}>{MATCH[w.match]}</span></div>
                <p>{w.why}</p>
              </li>
            ))}
          </ul>
        </section>
        <section>
          {questions.length > 0 && <h2>Questions for you</h2>}
          {questions.length > 0 && open.length === 0 && (
            <p className="sub">{saved ? `All answered. ${saved} new ${saved === 1 ? "fact" : "facts"} saved to your profile.` : "All answered."}</p>
          )}
          {open.map((q) => (
            <div className="ask" key={q.id}>
              <form action={answerQuestion.bind(null, q.id)}>
                <label htmlFor={q.id}>{q.text}</label>
                <textarea id={q.id} name="answer" rows={3} required placeholder={q.hint} />
                <label className="inline">
                  Where was this?
                  <select name="entryId" className="plain" defaultValue={q.entryId}>
                    {entries.filter((e) => e.kind !== "skills").map((e) => (
                      <option key={e.id} value={e.id}>{e.kind === "experience" || e.kind === "education" ? e.org : e.title}</option>
                    ))}
                  </select>
                </label>
                <Submit>Save to profile</Submit>
              </form>
              <form action={declineQuestion.bind(null, q.id)}><Submit className="text">No, I haven’t</Submit></form>
            </div>
          ))}
          {!hasCv && (
            <div className="write">
              <h2>Your CV</h2>
              <form action={startCv.bind(null, job.id)} className="row">
                <select className="plain" name="templateId" aria-label="CV to start from" defaultValue={fit.templateId}>
                  {templates.map((t) => <option key={t.id} value={t.id}>{t.name} CV{t.id === fit.templateId ? " (suggested)" : ""}</option>)}
                </select>
                <Submit>Write my CV</Submit>
              </form>
              {open.length > 0 && <p className="sub">Answer the questions first if you can. Your answers can go straight into it.</p>}
            </div>
          )}
        </section>
      </div>
      <details className="more"><summary>Read the posting</summary><p className="posting">{job.posting}</p></details>
    </>
  );
}
