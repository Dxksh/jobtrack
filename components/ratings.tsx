import type { Match, Want } from "@/lib/types";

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

/** What an employer asks for, and how much of it he has. */
export const Needs = ({ wants }: { wants: Want[] }) => (
  <ul className="needs">
    {wants.map((w, i) => (
      <li key={i}>
        <div>
          <span><b>{w.need}</b>{w.weight === "essential" ? " (must have)" : w.weight === "nice" ? " (a bonus)" : ""}</span>
          <span className={`match ${w.match}`}><Mark match={w.match} />{MATCH[w.match]}</span>
        </div>
        <p>{w.why}</p>
      </li>
    ))}
  </ul>
);

const AROUND = 2 * Math.PI * 33;
const Ring = ({ score, name }: { score: number; name: string }) => (
  <div>
    <div className="ring">
      <svg aria-hidden="true" width="76" height="76" viewBox="0 0 76 76">
        <circle cx="38" cy="38" r="33" />
        <circle cx="38" cy="38" r="33" strokeDasharray={`${(AROUND * score) / 100} ${AROUND}`} transform="rotate(-90 38 38)" />
      </svg>
      <b>{score}</b>
    </div>
    <span>{name}</span>
  </div>
);

import type { Rating } from "@/lib/find";

/** The navy panel. `children` goes under the rings. */
export function Ratings({ rating: { profile, preferences, label }, children }: { rating: Rating; children?: React.ReactNode }) {
  return (
    <div className="ratings">
      {label && <b>{label}</b>}
      <div className="rings">
        {profile !== null && <Ring score={profile} name="Profile" />}
        {preferences !== null && <Ring score={preferences} name="Preferences" />}
      </div>
      {children}
    </div>
  );
}
