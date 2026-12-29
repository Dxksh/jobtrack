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
export type Fit = {
  verdict: string;
  catch: string;
  wants: { need: string; match: Match; why: string }[];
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

export type Seed = {
  contact: Contact;
  entries: (Omit<Entry, "right" | "links" | "location" | "dates" | "org"> &
    Partial<Entry> & { facts: { id: string; text: string; confirmed?: boolean; note?: string }[] })[];
  templates: Template[];
  visa?: Visa;
  answers?: Omit<Answer, "id">[];
};
