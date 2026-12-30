import type { Metadata } from "next";
import Link from "next/link";
import { saveContact, saveVisa } from "@/app/actions";
import { Submit } from "@/components/bits";
import { AddFact, FactRow } from "@/components/facts";
import { WantsForm } from "@/components/wants-form";
import { asLines, coverage } from "@/lib/companies";
import * as db from "@/lib/db";
import { hasLinkedInKey } from "@/lib/find";

export const metadata: Metadata = { title: "Profile" };

export default async function Profile({ searchParams }: PageProps<"/profile">) {
  const onlyUnconfirmed = (await searchParams).show === "unconfirmed";
  const entries = db.entries();
  const facts = db.facts();
  const contact = db.contact();
  const visa = db.visa();
  const wants = db.wants();
  const companies = asLines(db.companies());
  const covered = coverage(db.companies());
  const waiting = facts.filter((f) => !f.confirmed).length;

  return (
    <>
      <div className="head">
        <div className="title"><h1>Profile</h1><p>Only ticked facts can go on a CV</p></div>
        <AddFact entries={entries} />
      </div>
      {(waiting > 0 || onlyUnconfirmed) && (
        <div className={waiting ? "notice" : "notice done"}>
          <b role="status">{waiting === 0 ? "Everything is confirmed" : `${waiting} ${waiting === 1 ? "fact needs" : "facts need"} your tick`}</b>
          <Link className="plain" href={onlyUnconfirmed ? "/profile" : "/profile?show=unconfirmed"}>{onlyUnconfirmed ? "Show everything" : "Show only these"}</Link>
        </div>
      )}
      <div className="cols">
        <div>
          {entries.map((e) => {
            const own = facts.filter((f) => f.entryId === e.id && (!onlyUnconfirmed || !f.confirmed));
            if (!own.length && onlyUnconfirmed) return null;
            const byOrg = e.kind === "experience" || e.kind === "education";
            const about = [byOrg ? e.title : e.org, e.dates].filter(Boolean).join(", ");
            return (
              <section className="card group" key={e.id}>
                <div><h2>{byOrg ? e.org : e.title}</h2>{about && <p className="sub">{about}</p>}</div>
                <div>{own.map((f) => <FactRow key={f.id} fact={f} />)}{!own.length && <p className="sub">No facts here yet.</p>}</div>
              </section>
            );
          })}
        </div>
        <div>
          <WantsForm wants={wants} companies={companies} covered={covered} linkedInKey={hasLinkedInKey()} key={JSON.stringify([wants, companies])} />
          <form action={saveVisa} className="card" key={JSON.stringify(visa)}>
            <div><h2>Right to work</h2><p className="sub">Used for the visa check. It stays on your Mac and isn’t sent to Claude. Leave the date empty if you don’t have a visa.</p></div>
            <label>Visa<input name="name" defaultValue={visa?.name} placeholder="Graduate visa" /></label>
            <label>Ends on<input type="date" name="ends" defaultValue={visa?.ends} /></label>
            <Submit className="plain">Save visa</Submit>
          </form>
          <form action={saveContact} className="card" key={JSON.stringify(contact)}>
            <div><h2>Contact details</h2><p className="sub">Printed at the top of your CV. Never sent to Claude.</p></div>
            <label>Name<input name="name" required defaultValue={contact.name} /></label>
            <label>Phone<input name="phone" defaultValue={contact.phone} /></label>
            <label>Location<input name="location" defaultValue={contact.location} /></label>
            <Submit className="plain">Save contact details</Submit>
          </form>
        </div>
      </div>
    </>
  );
}
