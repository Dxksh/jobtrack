import type { Metadata } from "next";
import Link from "next/link";
import { checkForJobs } from "@/app/actions";
import { Submit, Watch } from "@/components/bits";
import { FoundLists, StartCheck } from "@/components/found";
import { WantsForm } from "@/components/wants-form";
import { fullDay, shortDay, today } from "@/lib/dates";
import { CLAUDE, findings, isDue } from "@/lib/find";
import { KIND_LABELS, type Check, type Wants } from "@/lib/types";

export const metadata: Metadata = { title: "Find jobs" };

const many = (n: number, one: string, more = `${one}s`) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : more}`;
const few = (list: string[]) => (list.length <= 3 ? list.join(", ") : `${list.slice(0, 2).join(", ")} and ${list.length - 2} more`);

/** One or two companies failing is only worth a line under "Couldn’t check". */
const MANY_FAILED = 3;

function checkedText(c: Check): string {
  const on = c.finishedAt.slice(0, 10) === today() ? "" : ` on ${shortDay(c.finishedAt)}`;
  return `Checked ${many(c.seen, "job")} at ${many(c.companies, "company", "companies")}${on} at ${c.finishedAt.slice(11).replace(/^0/, "")}`;
}

function LookingFor({ wants }: { wants: Wants }) {
  return (
    <div className="looking">
      <span>Looking for</span>
      <ul>
        <li>{few(wants.kinds.map((k) => KIND_LABELS[k]))}</li>
        <li>{few(wants.roles)}</li>
        <li>{few(wants.places)}</li>
        {wants.minPay > 0 && <li>£{wants.minPay.toLocaleString("en-GB")} or more</li>}
      </ul>
      <Link className="text" href="/profile#looking">Change</Link>
    </div>
  );
}

/** Each part of a check fills a third of the bar. */
const STEPS: Record<Check["step"], { from: number; say: string }> = {
  search: { from: 0, say: "searches done" }, open: { from: 1 / 3, say: "postings opened" }, read: { from: 2 / 3, say: "postings read by Claude" },
};

function Checking({ check }: { check: Check }) {
  const share = check.total ? check.done / check.total : 0;
  const { from, say } = STEPS[check.step];
  const width = from + share / 3;
  return (
    <section className="card checking">
      <h2>Checking for new jobs</h2>
      <div className="bar" aria-hidden="true"><i style={{ width: `${Math.round(100 * width)}%` }} /></div>
      <p className="sub" role="status">
        {check.total ? `${check.done} of ${check.total} ${say}.` : "Starting."} You can keep using the app.
      </p>
    </section>
  );
}

export default function FindJobs() {
  const f = findings();
  const title = <div className="title"><h1>Find jobs</h1><p>{fullDay(today())}</p></div>;
  if (!f) return <>{title}<WantsForm wants={null} companies="" first /></>;

  const { wants, check, running, worth, problems } = f;
  const failed = problems.filter((p) => p.error !== f.onlineError && p.name !== CLAUDE);
  const anyNew = worth.some((j) => j.when === "new today");
  const lists = <FoundLists worth={worth} rest={f.rest} hidden={f.hidden} problems={problems} heading={running ? (anyNew ? "Today’s list" : "The list so far") : worth.length && !anyNew ? "Still open from earlier days" : undefined} />;
  const empty = !worth.length && !f.rest.length && !f.hidden.length;

  if (running) return <>{title}<Watch /><Checking check={check!} />{!empty && lists}</>;
  return (
    <>
      {f.asked && <Watch />}
      {isDue() && <StartCheck />}
      {title}
      <section className="list">
        <div className="head">
          <div className="subhead">
            <h2>{anyNew ? `${many(worth.length, "job")} worth a look` : "Nothing new worth a look today"}</h2>
            {check && check.seen > 0 && <p className="sub">{checkedText(check)}</p>}
          </div>
          {f.canCheck && <form action={checkForJobs}><Submit className="plain">Check again</Submit></form>}
        </div>
        <LookingFor wants={wants} />
        {!f.canCheck && <p className="card sub">The online search is switched off in your profile, so there’s nothing to check.</p>}
        {(f.onlineError || f.claudeError || failed.length >= MANY_FAILED) && <div className="notice" role="alert"><p>{[f.onlineError, failed.length >= MANY_FAILED && `${failed.length} companies’ careers sites couldn’t be checked.`, f.claudeError].filter(Boolean).join(" ")} Jobs found earlier are still here.</p></div>}
      </section>
      {(!empty || problems.length > 0) && lists}
    </>
  );
}
