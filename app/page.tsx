import Link from "next/link";
import { Progress, Submit, Watch } from "@/components/bits";
import { StartCheck } from "@/components/found";
import { fullDay, today } from "@/lib/dates";
import { isDue } from "@/lib/find";
import { overview } from "@/lib/overview";
import { lastDate } from "@/lib/progress";
import { markAssessed, markChased } from "./actions";

export default function Home() {
  const { todo, recent, total, busy } = overview();
  return (
    <>
      {busy && <Watch />}
      {isDue() && <StartCheck />}
      <div className="title"><h1>Home</h1><p>{fullDay(today())}</p></div>
      <section className="list">
        <h2>To do</h2>
        {todo.length === 0
          ? <p className="card sub">{total ? "Nothing to do right now." : <span>Nothing to do yet. <Link href="/add">Add a job</Link> to start.</span>}</p>
          : (
            <ul className="rows">
              {todo.map((t) => (
                <li key={t.jobId ?? "profile"}>
                  <div><b>{t.title}</b><small>{t.detail}</small></div>
                  <div className="row">
                    {t.done === "chased" && <form action={markChased.bind(null, t.jobId!)}><Submit className="text">I’ve chased it</Submit></form>}
                    {t.done === "assessed" && <form action={markAssessed.bind(null, t.jobId!)}><Submit className="text">I’ve done it</Submit></form>}
                    <Link className="plain" href={t.href}>{t.action}</Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
      </section>
      <section className="list">
        <div className="head"><h2>Recent applications</h2>{total > 0 && <Link className="text" href="/applications">See all</Link>}</div>
        {recent.length === 0
          ? <p className="card sub">{total ? "Your jobs are all in the to-do list." : "Jobs you’ve applied for will show here."}</p>
          : (
            <ul className="rows recent">
              {recent.map((j) => (
                <li key={j.id}>
                  <div><Link href={`/jobs/${j.id}`}>{j.title || "New job"}</Link><small>{j.company}</small></div>
                  <div><b>{j.stage}</b><Progress stage={j.stage} /></div>
                  <small>{lastDate(j)}</small>
                </li>
              ))}
            </ul>
          )}
      </section>
    </>
  );
}
