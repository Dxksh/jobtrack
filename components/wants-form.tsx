"use client";

import { useState } from "react";
import { saveWants } from "@/app/actions";
import { JOB_KINDS, KIND_LABELS, type JobKind, type Wants } from "@/lib/types";
import { Submit } from "./bits";

/** With `first`, this is the first use of Find jobs, and saving starts a check. */
export function WantsForm({ wants, companies, covered, linkedInKey, first = false }: { wants: Wants | null; companies: string; covered?: { direct: number; searchOnly: string[] };
  /** Whether there is an Apify key to search LinkedIn with. */
  linkedInKey: boolean; first?: boolean }) {
  const [kinds, setKinds] = useState<JobKind[]>(wants?.kinds ?? ["scheme", "permanent", "contract"]);
  return (
    <form action={saveWants} className={first ? "card wants narrow" : "card wants"} id="looking">
      <div>
        <h2>{first ? "What are you looking for?" : "What I’m looking for"}</h2>
        <p className="sub">{first ? "Jobtrack searches for jobs like these once a day, when you open it. You can change this later in your profile." : "Used by Find jobs to choose and rate jobs."}</p>
      </div>
      <label>Roles, one on each line<textarea name="roles" rows={Math.min(12, Math.max(3, wants?.roles.length ?? 0))} required defaultValue={wants?.roles.join("\n")} placeholder={"Software engineer\nData analyst"} /></label>
      <label>Places, favourite first<textarea name="places" rows={Math.min(10, Math.max(4, wants?.places.length ?? 0))} required defaultValue={wants?.places.join("\n")} placeholder={"Leeds\nRest of the UK\nRemote in the UK"} /></label>
      <label>Places abroad where you don’t need a visa<textarea name="settled" rows={Math.max(2, wants?.settled?.length ?? 0)} defaultValue={wants?.settled?.join("\n")} placeholder="Toronto" /></label>
      <div>
        <label>Companies you’d most like, one on each line<textarea name="companies" rows={8} defaultValue={companies} placeholder={"Acme\nBright Bank, BrightBank"} /></label>
        <p className="sub">Their graduate schemes are searched for by name and rated higher. If a company goes by other names, add them after a comma.</p>
        {!!covered?.direct && (
          <p className="sub">
            Jobtrack reads the careers sites of {covered.direct} of these itself.
            {covered.searchOnly.length > 0 && ` It can only look for the rest ${linkedInKey ? "on LinkedIn and in the online search, which miss some" : "in the online search, which misses many"}, so check their sites yourself: ${covered.searchOnly.join(", ")}.`}
          </p>
        )}
      </div>
      <fieldset>
        <legend>Kinds of job</legend>
        {JOB_KINDS.map((k) => (
          <label className="tick" key={k}>
            <input type="checkbox" name="kinds" value={k} checked={kinds.includes(k)} required={!kinds.length} onChange={(e) => setKinds(e.target.checked ? [...kinds, k] : kinds.filter((x) => x !== k))} />{KIND_LABELS[k]}
          </label>
        ))}
      </fieldset>
      <label className="pay">Lowest pay, a year<input name="minPay" inputMode="numeric" defaultValue={wants ? `£${wants.minPay.toLocaleString("en-GB")}` : ""} placeholder="£30,000" /></label>
      <div>
        <label className="tick"><input type="checkbox" name="online" defaultChecked={wants?.online !== false} />Use the career-ops online search</label>
        <p className="sub">A free job search by another project. It’s sent the companies above and search words made from your roles and places, never your name, CV or profile.</p>
      </div>
      {linkedInKey && (
        <div>
          <input type="hidden" name="hasLinkedIn" value="yes" />
          <label className="tick"><input type="checkbox" name="linkedIn" defaultChecked={wants?.linkedIn !== false} />Search LinkedIn once a day</label>
          <p className="sub">Done through Apify with your key, for about 9 cents of your credit a day at most. It’s sent search words, places and the companies above that Jobtrack can’t read itself, never your name, CV or LinkedIn login.</p>
        </div>
      )}
      <Submit className={first ? "primary" : "plain"}>{first ? "Save and check for jobs" : "Save"}</Submit>
    </form>
  );
}
