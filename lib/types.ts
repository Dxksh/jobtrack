export const STAGES = ["To apply", "Applied", "Assessment", "Interview", "Offer", "Rejected"] as const;
export type Stage = (typeof STAGES)[number];

export type Link = { label: string; url: string };
export type Contact = { name: string; phone: string; location: string; links: Link[] };

export const KINDS = ["about", "experience", "project", "leadership", "education", "skills"] as const;
export type Kind = (typeof KINDS)[number];

export type Entry = {
  id: string;
  kind: Kind;
  title: string;
  org: string;
  location: string;
  dates: string;
  right: string;
  links: Link[];
};
export type Fact = { id: string; entryId: string; text: string; confirmed: boolean; note: string };

/** One line of a CV. `facts` are the profile facts that back it up. */
export type Line = {
  id: string;
  label?: string;
  text: string;
  facts: string[];
  /** Wording on the template; null when the template has no such line. */
  was?: string | null;
  /** Set when he has read a flagged line and says it is right. */
  accepted?: boolean;
  /** Set when he typed this wording himself, so shortening leaves it alone. */
  own?: boolean;
};
export type EntryStyle = "job" | "project" | "education" | "simple";
export type CvEntry = {
  entryId: string;
  style: EntryStyle;
  title: string;
  org: string;
  location: string;
  dates: string;
  right: string;
  links: Link[];
  lines: Line[];
};
export type CvSection =
  | { id: string; title: string; kind: "text" | "skills"; lines: Line[] }
  | { id: string; title: string; kind: "entries"; entries: CvEntry[] };
export type CvDoc = { sections: CvSection[] };

export type Template = { id: string; name: string; doc: CvDoc };
export type Cv = {
  doc: CvDoc;
  templateId: string;
  pages: number;
  leftOut: string[];
  /** The suggestions behind this CV. CVs written before there were any have none. */
  plan: Plan | null;
  updatedAt: string;
};

/** One suggested change for a job. Its wording is already written, so it can be ticked on and off. */
export type Change = {
  id: string;
  /** What the job asks for. */
  need: string;
  say: string;
  where: string;
  /** How much it helps for this job, from 1 to 5. */
  worth: number;
  on: boolean;
  /** New wording by line id. Null leaves the line out. */
  edits: Record<string, { text: string; facts: string[] } | null>;
  /** A new line, and the entry it goes under. */
  add: { sectionId: string; entry: CvEntry; line: Line } | null;
};
/** What was done to a line by hand. It wins over any suggestion. */
export type OwnEdit = { text?: string; removed?: true; accepted?: true };
export type Plan = { base: CvDoc; changes: Change[]; gaps: string[]; own: Record<string, OwnEdit> };

/** One paragraph of a cover letter. `from` says what it draws on besides profile facts. */
export type Source = "role" | "company" | "posting";
export type Paragraph = Line & { from: Source[]; standard?: boolean };
export type Letter = {
  paragraphs: Paragraph[];
  /** Printed above the greeting when it should differ from the job's own title. */
  heading?: string;
  address: string;
  /** His own answers to "Why this role?" and "Why this company?". */
  whyRole: string;
  whyCompany: string;
  pages: number;
  updatedAt: string;
};
/** An answer to one question on this job's application form. */
export type Reply = {
  id: string;
  jobId: string;
  question: string;
  /** 0 when the form gives no limit. */
  limit: number;
  unit: "words" | "characters";
  notes: string;
  text: string;
  facts: string[];
  /** Questions to him about things only he knows. */
  ask: string[];
  accepted: boolean;
  writing: boolean;
  error: string;
};
/** Notes to speak from for one interview or video question. */
export type Prep = {
  id: string;
  jobId: string;
  /** Empty while Claude is choosing likely questions. */
  question: string;
  /** What in the posting makes it likely, for a question Claude suggested. */
  why: string;
  suggested: boolean;
  open: string;
  points: string[];
  followUp: string;
  /** One question to him about something only he knows, or empty. */
  ask: string;
  notes: string;
  facts: string[];
  accepted: boolean;
  writing: boolean;
  error: string;
};
export type Answer = { id: string; question: string; answer: string };

export type Visa = { name: string; ends: string };
/** What the posting says about visas and contract length. Dates are YYYY-MM-DD or empty. */
export type VisaSignal = {
  sponsorship: "offers" | "refuses" | "permanent" | "silent";
  quote: string;
  months: number;
  start: string;
  end: string;
  termQuote: string;
};
export type VisaChoice = { setAside: boolean; sponsor: { name: string; town: string } | null; noneOfThese: boolean };

export type Match = "yes" | "partly" | "unconfirmed" | "no";
/** How much a posting says a requirement matters. "essential" is only used when its own words say so. */
export type Weight = "essential" | "important" | "nice";
/** One thing an employer asks for. `weight` is missing on jobs checked before ratings existed. */
export type Want = { need: string; match: Match; why: string; weight?: Weight };
/** What Claude made of a found job. `experience` is the posting's words when it wants much more experience than he has. */
export type Reading = {
  say: string;
  wants: Want[];
  experience: string;
  /** Which version of his profile it was compared with. */
  profile: string;
};
export type Fit = {
  verdict: string;
  catch: string;
  wants: Want[];
  templateId: string;
  /** Missing on jobs checked before the visa check existed. */
  visa?: VisaSignal;
};
export type Question = {
  id: string;
  jobId: string;
  text: string;
  hint: string;
  entryId: string;
  status: "open" | "saved" | "no";
};
export type Job = {
  id: string;
  title: string;
  company: string;
  location: string;
  closes: string;
  url: string;
  posting: string;
  stage: Stage;
  appliedOn: string;
  /** The day an assessment is due, and the day he did it. */
  assessBy: string;
  assessedOn: string;
  interviewAt: string;
  chasedOn: string;
  notes: string;
  fit: Fit | null;
  busy: "" | "fit" | "cv" | "letter";
  error: string;
  createdAt: string;
  updatedAt: string;
};

/** Find jobs. Roles and places are as he typed them, and places are in order of preference. */
export const JOB_KINDS = ["scheme", "permanent", "contract", "internship"] as const;
export type JobKind = (typeof JOB_KINDS)[number];
export const KIND_LABELS: Record<JobKind, string> = { scheme: "Graduate schemes", permanent: "Permanent jobs", contract: "Fixed-term contracts", internship: "Internships" };
export type Wants = { roles: string[]; places: string[]; kinds: JobKind[]; minPay: number;
  /** Places abroad where he can work without a visa. */
  settled?: string[];
  /** False when he has switched off the career-ops online search. */
  online?: boolean;
  /** False when he has switched off LinkedIn. It also needs his Apify key. */
  linkedIn?: boolean;
};

/** Something an employer says outside its postings that could affect him, with where and when it was read. */
export type CompanyRule = { say: string; link: string; checked: string };
export type Company = {
  id: string;
  name: string;
  /** Other names it goes by. */
  also?: string[];
  /** The register entry confirmed for this company. */
  sponsor: { name: string; town: string } | null;
  /** Where it lists its jobs, when Jobtrack can read that directly. See lib/listings.ts. */
  boards?: string[];
  on: boolean;
  rules: CompanyRule[];
};
/** A job found by a check. */
export type FoundJob = {
  id: string;
  title: string;
  company: string;
  places: string[];
  url: string;
  /** Every source that listed it. */
  sources: { name: string; url: string; ref: string }[];
  /** The kind of contract, in the source's own words. */
  type: string;
  /** Pay as the source gave it, or empty. */
  pay: string;
  /** Dates are YYYY-MM-DD or empty. */
  posted: string;
  closes: string;
  /** Empty until the posting has been opened. */
  posting: string;
  /** Why the posting couldn't be opened, or empty. */
  unopened: string;
  status: "open" | "added" | "dismissed" | "closed";
  /** Set when he chose "Show anyway" on a hidden job. */
  shown: boolean;
  /** His application, once added. */
  jobId: string;
  firstSeen: string;
  lastSeen: string;
  /** The last day its posting was tried, and the last day it was seen to be open. */
  triedOn?: string;
  openOn?: string;
  /** The day it was listed again after closing. */
  relisted?: string;
  /** Missing until Claude has read the posting. */
  reading?: Reading;
  /** While Claude reads it because he asked, and why that failed. */
  asked?: boolean;
  askError?: string;
};
/** One run through the sources. */
export type Check = {
  id: string;
  startedAt: string;
  /** Empty while it is running. */
  finishedAt: string;
  step: "search" | "open" | "read";
  done: number;
  total: number;
  /** Everything the sources listed, before any was dropped. */
  seen: number;
  companies: number;
  sources: { name: string; error: string }[];
  /** Sites that said they’d had too many requests, so they’re left alone for the rest of the day. */
  busy: string[];
};

export type Seed = {
  contact: Contact;
  entries: (Omit<Entry, "right" | "links" | "location" | "dates" | "org"> &
    Partial<Entry> & { facts: { id: string; text: string; confirmed?: boolean; note?: string }[] })[];
  templates: Template[];
  visa?: Visa;
  answers?: Omit<Answer, "id">[];
};
