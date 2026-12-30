import { addMonths, daysBetween, month } from "./dates.ts";
import { noVisaNeeded, placeOf, type Place } from "./places.ts";
import type { CompanyRule, Entry, FoundJob, JobKind, Wants } from "./types.ts";
import { START_WITHIN_MONTHS } from "./visa.ts";
import { clearance, graduateVisa, graduation, nationality, payOf, permanentRight, refusesGraduateVisa, sentences, sponsorship, type Pay, type Sponsorship } from "./wording.ts";

/** Chooses which found jobs he sees, in code and without a network. Every reason to hide one is a sentence from its posting. */

const SENIOR = /\b(?:engineer|developer|analyst|consultant|scientist) (?:iii|iv|3|4)\b|\b(senior|snr|sr|staff|principal|lead(?! generation)|director|head of|vp|vice president|managers?|managing)\b/i;
export const tooSenior = (title: string) => SENIOR.test(title);

/**
 * What an employer must pay to sponsor someone on a Graduate visa: 70% of the job's standard going rate, and at least £33,400.
 * Checked on 25 December 2026.
 * https://www.gov.uk/skilled-worker-visa/when-you-can-be-paid-less
 * https://www.gov.uk/government/publications/skilled-worker-visa-going-rates-for-eligible-occupations/skilled-worker-visa-going-rates-for-eligible-occupation-codes
 */
const SPONSOR_PAY = { least: 33_400, developer: 38_290, dataEngineer: 38_430, consultant: 35_140, businessAnalyst: 35_140 };

/** `grade` is null when the title doesn't say what the job is, as with "Graduate Programme", and the posting hasn't been read. */
export type Role = { name: string; grade: number | null; sponsorPay: number };
type RoleRule = Role & {
  /** Which of the roles he types turn this on. */
  typed: RegExp;
  title: RegExp;
  not?: RegExp;
  /** Checked against the posting, once there is one. */
  posting?: (text: string) => boolean;
};

const EARLY = "graduates?|grad|intern(?:ship)?s?|programme|program|scheme|academy|associate|analyst";
const BUILDS = "(?:engineer\\w*|develop(?:er|ers|ment))";
/** Both parts of a title, in either order. */
const both = (a: string, b: string) => new RegExp(`\\b(?:${a})\\b.*\\b(?:${b})\\b|\\b(?:${b})\\b.*\\b(?:${a})\\b`, "i");
const SELLING = /\b(sales(?! and trading)|selling|recruit\w*|talent|marketing|law|legal|teach\w*|nurs\w*|procurement|trainer|tutor)\b/i;
const OTHER_FIELDS = new RegExp(`${SELLING.source}|\\b(civil|structural|mechanical|electrical|electronic|chemical|geotech\\w*|highways?|water|rail|transport|survey\\w*|architectur\\w*|construction|building|environment\\w*|ecolog\\w*|planning|planner|clinical|medical|dental|pharma\\w*|veterinary|teacher|education|solicitor|paralegal|hr|human resources|people|pr|communications?|journalis\\w*|retail|store|hospitality|chef|hotel|property|estates?|lettings|mortgage|travel|beauty|fashion|buying|merchandis\\w*|supply chain|logistics|manufactur\\w*|production|process engineer\\w*|audit|tax|actuar\\w*|accountan\\w*|agricultur\\w*|food|social work|police|prison|fundrais\\w*|optic\\w*|funeral|wedding|acoustic\\w*|hydro\\w*|ground investigation|sustainability|cost|admissions|valuation|hygiene|physics|aviation|maritime|electronics|rf|benefits|pensions?|commercial management|cladding|design|service delivery|field service|journalist|presenter|customer experience|mortgages)\\b`, "i");

const PHYSICAL = /\b(food|recipes?|ingredients?|flavours?|cosmetics?|beauty|skincare|fragrance|fashion|garments?|apparel|footwear|textiles?|packaging|formulations?|chemist\w*|mechanical|cad|injection moulding|furniture|toys?|jewellery|homeware|drinks?|bakery|sensory)\b/gi;
const DIGITAL = /\b(software|digital|apps?|web|technology|data|sql|python|platforms?|api|agile|ux|user research|engineers?|cloud|saas|fintech|funds?|financial)\b/gi;
const different = (text: string, words: RegExp) => new Set([...text.matchAll(words)].map((m) => m[0].toLowerCase())).size;

/** In order: the first that fits a title is used, so the more exact ones come first. */
const ROLES: RoleRule[] = [
  { name: "mobile", grade: 0.7, sponsorPay: SPONSOR_PAY.developer, typed: /\b(mobile|ios|android|software)\b/i, title: both("mobile|ios|android|flutter|react native", BUILDS) },
  { name: "full-stack", grade: 0.85, sponsorPay: SPONSOR_PAY.developer, typed: /full.?stack|\bsoftware\b/i, title: /\bfull.?stack\b/i },
  { name: "AI", grade: 1, sponsorPay: SPONSOR_PAY.developer, typed: /\b(ai|artificial intelligence|machine learning|ml)\b/i, not: SELLING,
    title: both("ai|artificial intelligence|machine learning|ml|llm|genai|agentic", `${BUILDS}|scientist|research\\w*|consult\\w+|${EARLY}`) },
  { name: "software", grade: 1, sponsorPay: SPONSOR_PAY.developer, typed: /\b(software|programmer|developer|web|back.?end|front.?end)\b/i,
    not: /\b(business|property|land|curriculum|training|talent|learning|partnerships?) develop/i,
    title: new RegExp(`\\bsoftware\\b.*\\b(?:${BUILDS}|${EARLY})\\b|(?:\\b(?:back.?end|front.?end|web|python|java|javascript|typescript|react|node|golang|cloud|devops|platform|site reliability|applications?|api)|c\\+\\+|c#|\\.net)\\s+(?:software )?${BUILDS}\\b|\\b(?:programmer|developer)\\b`, "i") },
  { name: "product", grade: 1, sponsorPay: SPONSOR_PAY.least, typed: /\bproduct\b/i, not: new RegExp(`${OTHER_FIELDS.source}|${PHYSICAL.source}`, "i"),
    title: new RegExp(`\\bproduct (?:develop\\w*|analy\\w+|innovation|strategy|${EARLY})\\b|\\b(?:${EARLY}|junior)\\b.*\\bproduct\\b`, "i"),
    posting: (text) => different(text, PHYSICAL) <= different(text, DIGITAL) },
  { name: "data engineering", grade: 0.85, sponsorPay: SPONSOR_PAY.dataEngineer, typed: /\bdata\b/i, title: /\b(data|analytics) (platform )?engineer/i, not: /\bdata cent/i },
  { name: "data", grade: 0.85, sponsorPay: SPONSOR_PAY.least, typed: /\b(data|analytics|bi)\b/i, title: both("data|analytics|insights?|reporting|bi|business intelligence", `scien\\w+|develop\\w+|${EARLY}`),
    not: new RegExp(`${SELLING.source}|\\bdata (?:entry|cent\\w+|protection)`, "i") },
  { name: "business analyst", grade: 0.85, sponsorPay: SPONSOR_PAY.businessAnalyst, typed: /business analy|\bconsult/i, title: /\b(business|systems) (systems )?analyst\b/i },
  { name: "consulting", grade: 1, sponsorPay: SPONSOR_PAY.consultant, typed: /\bconsult/i, not: OTHER_FIELDS,
    title: both("consult(?:ants?|ing|ancy)", `technology|tech|it|digital|data|cloud|software|ai|cyber\\w*|business|management|strategy|junior|solutions?|implementation|technical|systems?|erp|sap|salesforce|crm|transformation|${EARLY}`) },
  { name: "finance", grade: 0.85, sponsorPay: SPONSOR_PAY.least, typed: /\b(financ\w+|quant\w*|trading|invest\w+|banking)\b/i,
    title: both("quant(?:s|itative)?|financ\\w+|risk|trading|trade|markets|investments?|treasury|credit|pricing|portfolio|funds?|asset management", `${BUILDS}|technolog\\w+|${EARLY}`),
    not: SELLING, posting: (text) => /\b(python|sql)\b/i.test(text) },
  // Architects are seldom juniors, so the title has to say it is for one.
  { name: "architecture", grade: 1, sponsorPay: SPONSOR_PAY.consultant, typed: /\b(software|technology|consult\w*|it|digital|architect\w*)\b/i, not: SELLING,
    title: both("(?:enterprise|solutions?|technology|technical|cloud|data|it|digital|systems?|software|security|business) architect(?:s|ure)?", `${EARLY}|junior`) },
  { name: "technology", grade: 1, sponsorPay: SPONSOR_PAY.least, typed: /\b(software|technology|consult\w*|it|digital)\b/i, not: SELLING, title: both("technology|tech|digital|it|information (?:technology|systems)|enterprise (?:systems|applications|platforms)|cyber\\w*|cloud", EARLY) },
];
/** A scheme that may cover several jobs, so the title says little. */
const EARLY_CAREERS = /\b(graduate|grad)\b.*\b(programme|program|scheme|rotation\w*|academy|trainee\w*|analyst)\b|\b(programme|program|scheme)\b.*\bgraduates?\b|\b(analyst|rotational|future talent) (programme|program|scheme)\b|\boff.?cycle\b|\bsummer (analyst|intern\w*)\b|\bearly careers?\b|\bnew grads?\b|\bgraduates? 20\d\d\b|\b20\d\d graduates?\b/i;

/** Not open to someone who has finished a first degree, or not a job at all. */
const NOT_FOR_GRADUATES = /\bapprentic\w*|\bwerkstudent\w*|\bpre-? ?graduate\b|\bplacement year\b|\bspring (week|insight)|\b(alumni|talent) (community|pool|network)\b|\bregister (your )?interest\b|\bexpression of interest\b/i;
const notForGraduates = (title: string) =>
  NOT_FOR_GRADUATES.test(title) || (/\bundergraduate\b/i.test(title) && !/\bor graduate\b/i.test(title)) || (/\bphd\b/i.test(title) && !/\b(msc|masters?|bsc|bachelors?)\b/i.test(title));

const TECH = /\b(software|python|java(?:script)?|sql|coding|programming|developers?|cloud|aws|azure|machine learning|ai|analytics|digital|technology|agile|apis?|cyber\w*|databases?|automation)\b/gi;
const ENOUGH_TECH = 3;
const MIXED = { tech: 0.85, other: 0.3 };
/** A consultant title that says it is about technology. */
const TECH_CONSULTANT = /\b(technology|tech|it|digital|data|cloud|software|ai|cyber\w*|technical|systems?|erp|sap|salesforce|crm|implementation|solutions?|network)\b/i;

const hasWords = (title: string, typed: string) => typed.toLowerCase().split(/\W+/).filter(Boolean).every((w) => new RegExp(`\\b${w}\\b`, "i").test(title));

/** Which of the roles he wants this is, or null when it is none of them. */
export function roleOf(title: string, text: string, wanted: string[]): Role | null {
  if (notForGraduates(title)) return null;
  const isTech = different(text, TECH) >= ENOUGH_TECH;
  for (const r of ROLES) {
    if (!wanted.some((w) => r.typed.test(w)) || !r.title.test(title) || r.not?.test(title)) continue;
    if (text && r.posting && !r.posting(text)) continue;
    const unsure = r.name === "consulting" && !TECH_CONSULTANT.test(title);
    return { name: r.name, grade: !unsure || isTech ? r.grade : text ? MIXED.other : null, sponsorPay: r.sponsorPay };
  }
  const own = wanted.find((w) => !ROLES.some((r) => r.typed.test(w)) && hasWords(title, w));
  if (own) return { name: own, grade: 1, sponsorPay: SPONSOR_PAY.least };
  if (EARLY_CAREERS.test(title) && !OTHER_FIELDS.test(title)) return { name: "early careers", grade: !text ? null : isTech ? MIXED.tech : MIXED.other, sponsorPay: SPONSOR_PAY.least };
  return null;
}

/** `months` is 0 when the posting doesn't say how long it lasts. */
export type Kind = { name: JobKind; label: string; grade: number; months: number };
const KIND_GRADE = { scheme: 1, permanent: 0.9, long: 0.7, summer: 0.5, short: 0.3 };
const SHORT_MONTHS = 4;
const WEEKS_IN_MONTH = 4.33;

const NUMBERS = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const COUNT = `(\\d{1,2}|${NUMBERS.slice(1).join("|")}|eighteen|twenty[- ]four)`;
const JOB = "(?:contract|ftc|internship|placement|assignment|secondment|programme|program)";
const LASTS = [
  new RegExp(`\\b${COUNT}[- ](month|week)s?[- ](?:[\\w-]+[- ]){0,2}?${JOB}\\b`, "i"),
  new RegExp(`\\b${JOB}\\b[^.]{0,60}?\\b${COUNT}[- ](month|week)s?\\b(?!['’]? (?:probation|notice|experience))`, "i"),
];
function monthsOf(text: string): number {
  for (const s of sentences(text)) for (const r of LASTS) {
    const m = r.exec(s);
    if (!m) continue;
    const word = m[1].toLowerCase();
    const n = Number(word) || (word === "eighteen" ? 18 : word.startsWith("twenty") ? 24 : NUMBERS.indexOf(word));
    return m[2].toLowerCase() === "week" ? Math.round((n / WEEKS_IN_MONTH) * 10) / 10 : n;
  }
  return 0;
}

const INTERN = /\bintern(ship)?s?\b|\bplacement\b|\boff.?cycle\b|\bsummer (analyst|associate)\b/i;
const SCHEME = /\bgraduates?\b|\bnew grads?\b|\bgrad (programme|program|scheme)\b|\b(analyst|rotational) (programme|program|scheme)\b|\bearly careers? (programme|program|scheme)\b/i;
const SCHEME_WORDS = /\b(programme|program|scheme|rotation\w*)\b/i;
const FIXED = /\bfixed[- ]term\b|\bftc\b|\bmaternity cover\b|\btemporary\b/i;

/** What sort of job it is, or null when nothing says. "Full time" alone doesn't mean permanent. */
export function kindOf(title: string, text: string, type: string): Kind | null {
  const timed = (name: "internship" | "contract", label: string): Kind => {
    const months = monthsOf(`${title}\n${text}`);
    const grade = /\bsummer\b/i.test(title) ? KIND_GRADE.summer : months && months <= SHORT_MONTHS ? KIND_GRADE.short : KIND_GRADE.long;
    return { name, label, grade, months };
  };
  if (INTERN.test(title)) return timed("internship", "Internship");
  if (SCHEME.test(title)) return { name: "scheme", label: SCHEME_WORDS.test(title) ? "Graduate scheme" : "Graduate job", grade: KIND_GRADE.scheme, months: 0 };
  if (FIXED.test(title) || /\bcontract\b/i.test(title)) return timed("contract", "Fixed-term contract");
  if (/intern/i.test(type)) return timed("internship", "Internship");
  if (/contract|temporary|fixed/i.test(type)) return timed("contract", "Fixed-term contract");
  if (/permanent/i.test(type)) return { name: "permanent", label: "Permanent", grade: KIND_GRADE.permanent, months: 0 };
  if (FIXED.test(text) || new RegExp(`\\b${COUNT}[- ]months?[- ](?:[\\w-]+[- ])?contract\\b`, "i").test(text)) return timed("contract", "Fixed-term contract");
  if (/\bpermanent\b[^.]{0,20}\b(role|position|contract|job|basis|full|employ\w+)\b|\b(contract|type|status|basis)\b[^.]{0,20}\bpermanent\b/i.test(text))
    return { name: "permanent", label: "Permanent", grade: KIND_GRADE.permanent, months: 0 };
  return null;
}

export type Warning = { say: string; quote?: string; link?: string };
export type Judged = {
  role: Role;
  place: Place;
  kind: Kind | null;
  pay: Pay | null;
  /** Sponsorship doesn't matter abroad, without a visa, or when the job ends before the visa does. */
  sponsorship: Sponsorship & { matters: boolean };
  /** Whether it is one of the companies he picked, or null when he hasn't picked any. */
  favourite: boolean | null;
  warnings: Warning[];
  hidden: { say: string; quote: string } | null;
  /** Goes after every other job, whatever its rating. */
  lower: boolean;
  /** Not in the UK, so it can't lead to staying here. "settled" is a place where he can already work. */
  abroad: false | "visa" | "settled";
};
export type Dropped = { dropped: "old" | "senior" | "role" | "place" | "kind" };

const LONG_OPEN_DAYS = 90;
const OLD_DAYS = 180;
const TOO_OLD_DAYS = 365;

/** Jobs that open every year. */
const YEARLY = /\b(graduates?|grads?|intern(?:ship)?s?|early careers?)\b/i;

/** `visaEnds` is empty when he needs no visa, `graduated` is 0 when it isn't known, and `onOwnSite` is whether the company's own site lists the job now. */
export type About = { visaEnds: string; graduated: number; today: string; rules: CompanyRule[]; favourite?: boolean | null; onOwnSite?: boolean };

export function judge(job: Pick<FoundJob, "title" | "places" | "type" | "pay" | "posted" | "posting">, wants: Wants, about: About): Judged | Dropped {
  const { title, posting: text } = job;
  const listed = job.posted ? daysBetween(job.posted, about.today) : 0;
  // Some companies open the same page again every year, so its date says nothing about this year's job.
  const reused = !!about.onOwnSite && listed > OLD_DAYS && YEARLY.test(title);
  const age = reused ? 0 : listed;
  if (age > TOO_OLD_DAYS) return { dropped: "old" };
  if (tooSenior(title)) return { dropped: "senior" };
  const role = roleOf(title, text, wants.roles);
  if (!role) return { dropped: "role" };
  const place = placeOf(job.places, wants.places);
  if (!place) return { dropped: "place" };
  const kind = kindOf(title, text, job.type);
  if (kind && !wants.kinds.includes(kind.name)) return { dropped: "kind" };

  const needsVisa = !!about.visaEnds;
  const british = needsVisa ? nationality(title, text, "British") : null;
  const permanent = needsVisa ? permanentRight(text) : null;
  const uae = nationality(title, text, "UAE");
  const hidden = british?.level === "needs" ? { say: "Only for British nationals", quote: british.quote }
    : permanent?.level === "needs" ? { say: "Needs a permanent right to work", quote: permanent.quote }
    : needsVisa && refusesGraduateVisa(text) ? { say: "They don’t accept the Graduate visa", quote: refusesGraduateVisa(text)! }
    : uae?.level === "needs" ? { say: "Only for UAE Nationals", quote: uae.quote }
    : null;

  const pay = payOf(`${job.pay && `Salary: ${job.pay}`}\n${text}`);
  const timed = kind?.name === "contract" || kind?.name === "internship";
  const endsInTime = timed && kind.months > 0 && addMonths(addMonths(about.today, START_WITHIN_MONTHS), Math.ceil(kind.months)) <= about.visaEnds;
  const said = sponsorship(text);
  const matters = needsVisa && place.uk !== false && !endsInTime;
  const warnings: Warning[] = [];
  const old = age > OLD_DAYS;
  if (reused) warnings.push({ say: `This page was first put up in ${month(job.posted)}. It’s still on their site, but check which year it’s for.` });
  // Schemes are often open for months. Other jobs seldom are.
  if (text && age > (kind?.name === "scheme" ? OLD_DAYS : LONG_OPEN_DAYS)) warnings.push({ say: `It’s been listed since ${month(job.posted)}, which can mean they aren’t really hiring.` });
  else if (old) warnings.push({ say: `It was posted in ${month(job.posted)}, so it may have closed.` });
  const warn = (say: string, quote: string | null | undefined) => { if (quote) warnings.push({ say, quote }); };
  if (british?.level === "unclear") warn("The posting mentions British nationals.", british.quote);
  if (permanent?.level === "unclear") warn("Your visa may not be enough.", permanent.quote);
  if (uae?.level === "unclear") warn("The posting mentions UAE Nationals.", uae.quote);
  if (matters && said.says === "refuses") warn("They can’t sponsor you.", said.quote);
  if (needsVisa && !refusesGraduateVisa(text)) warn("The posting mentions the Graduate visa.", graduateVisa(text));
  warn("It needs security clearance, which often means years of living in the UK.", clearance(text));
  const wrongYear = graduation(text, about.graduated);
  warn("They may want a different graduation year.", wrongYear);
  if (matters && !timed && pay?.high && pay.high < role.sponsorPay) warnings.push({ say: "The pay may be too low to sponsor." });
  for (const { say, link } of about.rules) warnings.push({ say, link });

  return { role, place, kind, pay, sponsorship: { ...said, matters }, favourite: about.favourite ?? null, warnings, hidden, lower: old || !!wrongYear || uae?.level === "unclear", abroad: needsVisa && place.uk === false && (noVisaNeeded([place.name], wants.settled) ? "settled" : "visa") };
}

/** The year he finished his latest education, or 0 when his profile doesn't say. */
export const graduationYear = (entries: Pick<Entry, "kind" | "dates">[]) =>
  Math.max(0, ...entries.filter((e) => e.kind === "education").flatMap((e) => [...e.dates.matchAll(/\b20\d\d\b/g)].map((m) => Number(m[0]))));
