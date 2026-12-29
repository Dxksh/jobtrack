import type { Judged } from "./match.ts";
import type { Match, Want, Weight } from "./types.ts";

/** Rates found jobs in code, so the same facts always give the same number. */

const WEIGHT = { Sponsorship: 30, Kind: 25, Company: 20, Role: 20, Place: 15, Pay: 10 };
export type Part = { name: keyof typeof WEIGHT; weight: number; grade: number };
export type Preferences = {
  /** 0 to 100, or null when nothing about the job is known. */
  score: number | null;
  parts: Part[];
  /** What wasn't stated. It is left out of the sum, never scored low. */
  missing: string[];
};

/** What the sponsor register says: listed, not found, or "unsure" when only similar names are there. Null when it hasn't been downloaded. */
export type OnRegister = "listed" | "unsure" | "missing" | null;
const REGISTER_GRADE = { listed: 0.7, unsure: 0.5, missing: 0.3 };
const SAID_GRADE = { offers: 1, refuses: 0.1 };
/** A job abroad can't keep him in the UK, so it mustn't beat the same job here. Where he can already work, it counts the same as a UK company on the register, so the order of his places decides. */
const ABROAD_GRADE = { visa: 0.5, settled: REGISTER_GRADE.listed };
/** Graduate schemes at the companies he picked come first. */
const COMPANY_GRADE = { scheme: 1, other: 0.8, notPicked: 0.3 };
const PAY_GRADE = { canSponsor: 1, enough: 0.6, low: 0.2 };

/** How well a job fits what he asked for. */
export function preferences(job: Judged, register: OnRegister, minPay: number): Preferences {
  const parts: Part[] = [];
  const missing: string[] = [];
  const add = (name: Part["name"], grade: number | null | undefined, gap: string) => {
    if (grade == null) missing.push(gap);
    else parts.push({ name, weight: WEIGHT[name], grade });
  };
  const { says, matters } = job.sponsorship;
  if (matters) add("Sponsorship", says === "offers" || says === "refuses" ? SAID_GRADE[says] : register && REGISTER_GRADE[register], "sponsor register");
  else if (job.abroad) add("Sponsorship", ABROAD_GRADE[job.abroad], "");
  add("Kind", job.kind?.grade, "kind of job");
  if (job.favourite !== null) add("Company", !job.favourite ? COMPANY_GRADE.notPicked : job.kind?.name === "scheme" ? COMPANY_GRADE.scheme : COMPANY_GRADE.other, "");
  add("Role", job.role.grade, "role");
  add("Place", job.place.grade, "place");
  const low = job.pay?.low;
  add("Pay", low == null ? null : low >= job.role.sponsorPay ? PAY_GRADE.canSponsor : low >= minPay ? PAY_GRADE.enough : PAY_GRADE.low, job.pay ? "yearly pay" : "pay");
  const weight = parts.reduce((sum, p) => sum + p.weight, 0);
  return { score: weight ? Math.round((100 * parts.reduce((sum, p) => sum + p.weight * p.grade, 0)) / weight) : null, parts, missing };
}

const COUNTS: Record<Weight, number> = { essential: 3, important: 2, nice: 1 };
const HAS: Record<Match, number> = { yes: 1, partly: 0.5, unconfirmed: 0.5, no: 0 };
/** Fewer requirements than this is too little to rate. */
const LEAST_WANTS = 3;
/** How much of what an employer asks for he has, from 0 to 100. Null when the posting said too little, or was read before importance was noted. */
export function profile(wants: Want[]): number | null {
  if (wants.length < LEAST_WANTS || wants.some((w) => !w.weight)) return null;
  const total = wants.reduce((sum, w) => sum + COUNTS[w.weight!], 0);
  return Math.round((100 * wants.reduce((sum, w) => sum + COUNTS[w.weight!] * HAS[w.match], 0)) / total);
}

export const LABELS = [[80, "Strong match"], [65, "Worth applying"], [50, "Maybe"], [0, "Unlikely"]] as const;
/** A job that wants much more experience than he has is never called more than this. */
const TOO_SENIOR = 64;
/** Plain words for the average of the two ratings, once there are two. */
export function label(profile: number | null, wanted: number | null, tooSenior = false) {
  if (profile === null || wanted === null) return null;
  const average = Math.min((profile + wanted) / 2, tooSenior ? TOO_SENIOR : 100);
  return LABELS.find(([from]) => average >= from)![1];
}

type Ranked = Pick<Preferences, "score" | "missing"> & { lower: boolean };
/** Best first, and on a tie the job we know more about. One that is old, or asks for another graduation year, goes after all the others. */
export const byBest = (a: Ranked, b: Ranked) => Number(a.lower) - Number(b.lower) || (b.score ?? 0) - (a.score ?? 0) || a.missing.length - b.missing.length;
