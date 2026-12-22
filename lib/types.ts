export const STAGES = ["To apply", "Applied", "Interview", "Offer", "Rejected"] as const;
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
  updatedAt: string;
};

export type Match = "yes" | "partly" | "unconfirmed" | "no";
export type Fit = {
  verdict: string;
  catch: string;
  wants: { need: string; match: Match; why: string }[];
  templateId: string;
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
  interviewAt: string;
  chasedOn: string;
  notes: string;
  fit: Fit | null;
  busy: "" | "fit" | "cv";
  error: string;
  createdAt: string;
  updatedAt: string;
};

export type Seed = {
  contact: Contact;
  entries: (Omit<Entry, "right" | "links" | "location" | "dates" | "org"> &
    Partial<Entry> & { facts: { id: string; text: string; confirmed?: boolean; note?: string }[] })[];
  templates: Template[];
};
