import { answerQuestion, declineQuestion, startCv } from "@/app/actions";
import type { Entry, Fit, Job, Match, Question, Template } from "@/lib/types";
import type { VisaView } from "@/lib/visa";
import { Submit } from "./bits";
import { VisaCheck } from "./visa-check";

const MATCH: Record<Match, string> = { yes: "You have this", partly: "Partly", unconfirmed: "Not confirmed yet", no: "Gap" };

/** A tick, a half-filled ring or an empty one, always beside the words. */
function Mark({ match }: { match: Match }) {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
      {match === "yes"
        ? <><circle cx="8" cy="8" r="7" fill="currentColor" stroke="none" /><path d="M4.8 8.2l2.2 2.2 4.2-4.6" stroke="#fff" strokeWidth="1.8" /></>
        : <><circle cx="8" cy="8" r="6.2" />{match !== "no" && <path d="M8 1.8a6.2 6.2 0 0 1 0 12.4z" fill="currentColor" stroke="none" />}</>}
    </svg>
  );
}

export function FitStep({ job, fit, questions, entries, templates, hasCv, visa, visaSetAside }: {
  job: Job; fit: Fit; questions: Question[]; entries: Entry[]; templates: Template[]; hasCv: boolean;
  visa: VisaView | null; visaSetAside: boolean;
}) {
  const open = questions.filter((q) => q.status === "open");
  const saved = questions.filter((q) => q.status === "saved").length;
  return (
    <div className="fit">
      <section className="card verdict" aria-label="How well it fits">
        <p>{fit.verdict}</p>
        {fit.catch && <p className="warn"><b>Check first:</b> {fit.catch}</p>}
      </section>
      <div className="cols">
        <div>
          <section className="card">
            <h2>What they want</h2>
            <ul className="needs">
              {fit.wants.map((w) => (
                <li key={w.need}>
                  <div><b>{w.need}</b><span className={`match ${w.match}`}><Mark match={w.match} />{MATCH[w.match]}</span></div>
                  <p>{w.why}</p>
                </li>
              ))}
            </ul>
          </section>
          <details className="card more"><summary>Read the posting</summary><p className="posting">{job.posting}</p></details>
        </div>
        <div>
          {questions.length > 0 && (
            <section className="card">
              <h2>Questions for you</h2>
              {open.length === 0 && (
                <p className="sub">{saved ? `All answered. ${saved} new ${saved === 1 ? "fact" : "facts"} saved to your profile.` : "All answered."}</p>
              )}
              {open.map((q) => (
                <form key={q.id} className="ask" action={answerQuestion.bind(null, q.id)}>
                  <label htmlFor={q.id}><b>{q.text}</b></label>
                  {q.hint && <p className="sub" id={`${q.id}-hint`}>{q.hint}</p>}
                  <textarea id={q.id} name="answer" rows={3} required aria-describedby={q.hint ? `${q.id}-hint` : undefined} />
                  <label>
                    Where was this?
                    <select name="entryId" defaultValue={q.entryId}>
                      {entries.filter((e) => e.kind !== "skills").map((e) => (
                        <option key={e.id} value={e.id}>{e.kind === "experience" || e.kind === "education" ? e.org : e.title}</option>
                      ))}
                    </select>
                  </label>
                  <div className="row">
                    <Submit>Save to profile</Submit>
                    <Submit className="text" instead={declineQuestion.bind(null, q.id)}>No, I haven’t</Submit>
                  </div>
                </form>
              ))}
            </section>
          )}
          {visa && <VisaCheck jobId={job.id} view={visa} setAside={visaSetAside} />}
          {!hasCv && (
            <form className="card" action={startCv.bind(null, job.id)}>
              <h2>Your CV</h2>
              <select name="templateId" aria-label="CV to start from" defaultValue={fit.templateId}>
                {templates.map((t) => <option key={t.id} value={t.id}>{t.name} CV{t.id === fit.templateId ? " (suggested)" : ""}</option>)}
              </select>
              {open.length > 0 && <p className="sub">Answer the questions first if you can. Your answers can go straight into it.</p>}
              <Submit>Write my CV</Submit>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
