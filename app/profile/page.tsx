import type { Metadata } from "next";
import Link from "next/link";
import { saveContact, saveVisa } from "@/app/actions";
import { Submit } from "@/components/bits";
import { AddFact, FactRow } from "@/components/facts";
import * as db from "@/lib/db";

export const metadata: Metadata = { title: "Profile" };

export default async function Profile({ searchParams }: PageProps<"/profile">) {
  const onlyUnconfirmed = (await searchParams).show === "unconfirmed";
  const entries = db.entries();
  const facts = db.facts();
  const contact = db.contact();
  const visa = db.visa();
  const waiting = facts.filter((f) => !f.confirmed).length;

  return (
    <>
      <div className="head">
        <div><h1>Profile</h1><p className="sub">Only ticked facts can go on a CV.</p></div>
        <AddFact entries={entries} />
      </div>
      {(waiting > 0 || onlyUnconfirmed) && (
        <p className="notice">
          <span>
            <b>{waiting === 0 ? "Everything is confirmed." : `${waiting} ${waiting === 1 ? "fact needs" : "facts need"} your tick.`}</b>{" "}
            <Link href={onlyUnconfirmed ? "/profile" : "/profile?show=unconfirmed"}>{onlyUnconfirmed ? "Show everything" : "Show only these"}</Link>
          </span>
        </p>
      )}
      {!onlyUnconfirmed && (
        <section className="group">
          <div><h2>Right to work</h2><p className="sub">Used for the visa check. This stays on your Mac and isn’t sent to Claude. Leave the date empty if you don’t have a visa.</p></div>
          <form action={saveVisa} className="details" key={JSON.stringify(visa)}>
            <label>Visa<input name="name" defaultValue={visa?.name} placeholder="Graduate visa" /></label>
            <label>Ends on<input type="date" name="ends" defaultValue={visa?.ends} /></label>
            <Submit className="plain">Save visa</Submit>
          </form>
        </section>
      )}
      {entries.map((e) => {
        const own = facts.filter((f) => f.entryId === e.id && (!onlyUnconfirmed || !f.confirmed));
        if (!own.length && onlyUnconfirmed) return null;
        const byOrg = e.kind === "experience" || e.kind === "education";
        return (
          <section className="group" key={e.id}>
            <div>
              <h2>{byOrg ? e.org : e.title}</h2>
              <p className="sub">{byOrg ? e.title : e.org}{(byOrg ? e.title : e.org) && e.dates && <br />}{e.dates}</p>
            </div>
            <div>{own.map((f) => <FactRow key={f.id} fact={f} />)}{!own.length && <p className="sub">No facts here yet.</p>}</div>
          </section>
        );
      })}
      {!onlyUnconfirmed && (
        <section className="group">
          <div><h2>Contact details</h2><p className="sub">Printed at the top of your CV. Never sent to Claude.</p></div>
          <form action={saveContact} className="details" key={JSON.stringify(contact)}>
            <label>Name<input name="name" required defaultValue={contact.name} /></label>
            <label>Phone<input name="phone" defaultValue={contact.phone} /></label>
            <label>Location<input name="location" defaultValue={contact.location} /></label>
            <Submit className="plain">Save contact details</Submit>
          </form>
        </section>
      )}
    </>
  );
}
