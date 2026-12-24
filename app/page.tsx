import Link from "next/link";
import { Submit, Watch } from "@/components/bits";
import { shortDay } from "@/lib/dates";
import { overview } from "@/lib/overview";
import { addJob, markAssessed, markChased } from "./actions";

export default function Home() {
  const { todo, recent, total, sent, waiting, assessments, interviews, busy } = overview();
  return (
    <>
      {busy && <Watch />}
      <section className="hero">
        <form className="cta" action={addJob}>
          <h1><label htmlFor="posting">Found a job? Paste it here.</label></h1>
          <textarea id="posting" name="posting" rows={4} required placeholder="Paste a link to the job, or the whole job description" />
          <Submit className="go">Check the fit</Submit>
        </form>
        <div className="stats">
          <Link href="/applications"><b>{sent}</b><span>{sent === 1 ? "application" : "applications"} sent</span></Link>
          <Link href="/applications?stage=Applied"><b>{waiting}</b><span>waiting for a reply</span></Link>
          <Link href="/applications?stage=Assessment"><b>{assessments}</b><span>at assessment</span></Link>
          <Link href="/applications?stage=Interview"><b>{interviews}</b><span>at interview</span></Link>
        </div>
      </section>

      <div className="under">
        <section>
          <h2>To do</h2>
          {todo.length === 0 && <p className="empty">Nothing to do. Paste a job above to start.</p>}
          <ul className="stack">
            {todo.map((t) => (
              <li key={t.jobId ?? "profile"} className="item">
                <div><b>{t.title}</b><span>{t.detail}</span></div>
                <div className="row">
                  {t.done === "chased" && <form action={markChased.bind(null, t.jobId!)}><Submit className="text">I’ve chased it</Submit></form>}
                  {t.done === "assessed" && <form action={markAssessed.bind(null, t.jobId!)}><Submit className="text">I’ve done it</Submit></form>}
                  <Link className="plain" href={t.href}>{t.action}</Link>
                </div>
              </li>
            ))}
          </ul>
        </section>
        <section>
          <h2>Recent applications</h2>
          {recent.length === 0 && (
            <p className="empty">{total ? "Your jobs are all in the to-do list." : "Jobs you’ve applied for will show here."}</p>
          )}
          <ul className="stack">
            {recent.map((j) => (
              <li key={j.id}>
                <Link className="recent" href={`/jobs/${j.id}`}>
                  <span><b>{j.title}</b>{j.company}</span>
                  <span>{j.stage}<br />{shortDay(j.updatedAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
          <Link className="plain all" href="/applications">See all applications</Link>
        </section>
      </div>
    </>
  );
}
