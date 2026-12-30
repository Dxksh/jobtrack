import { randomUUID } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { today } from "./dates.ts";
import type { Answer, Check, Company, Contact, Cv, Entry, Fact, FoundJob, Job, Letter, Prep, Question, Reply, Seed, Template, Visa, VisaChoice, Wants } from "./types.ts";

export const dataDir = path.resolve(/* turbopackIgnore: true */ process.env.JOBTRACK_DATA ?? "data");
export const newId = () => randomUUID().slice(0, 8);

const SCHEMA = `
create table if not exists settings (key text primary key, value text not null);
create table if not exists entries (id text primary key, position integer not null, kind text not null, title text not null,
  org text not null, location text not null, dates text not null, right_text text not null, links text not null);
create table if not exists facts (id text primary key, position integer not null, entry_id text not null references entries(id),
  text text not null, confirmed integer not null, note text not null);
create table if not exists templates (id text primary key, position integer not null, name text not null, doc text not null);
create table if not exists jobs (id text primary key, title text not null, company text not null, location text not null,
  closes text not null, url text not null, posting text not null, stage text not null, applied_on text not null,
  interview_at text not null, chased_on text not null, notes text not null, fit text, busy text not null, error text not null,
  created_at text not null, updated_at text not null, assess_by text not null default '', assessed_on text not null default '');
create table if not exists questions (id text primary key, position integer not null,
  job_id text not null references jobs(id) on delete cascade,
  text text not null, hint text not null, entry_id text not null, status text not null);
create table if not exists cvs (job_id text primary key references jobs(id) on delete cascade, template_id text not null,
  doc text not null, pages integer not null, left_out text not null, updated_at text not null, plan text not null default '');
create table if not exists visa_choices (job_id text primary key references jobs(id) on delete cascade, choice text not null);
create table if not exists letters (job_id text primary key references jobs(id) on delete cascade, letter text not null);
create table if not exists replies (id text primary key, position integer not null,
  job_id text not null references jobs(id) on delete cascade, reply text not null);
create table if not exists preps (id text primary key, position integer not null,
  job_id text not null references jobs(id) on delete cascade, prep text not null);
create table if not exists answers (id text primary key, position integer not null, question text not null, answer text not null);
create table if not exists companies (id text primary key, position integer not null, company text not null);
create table if not exists found (id text primary key, position integer not null, job text not null);
create table if not exists checks (id text primary key, position integer not null, run text not null);
`;

/** Tests delete everything, so they must never open his own data. Node sets the first when it runs a folder of tests, and the second covers one run by itself. */
const isTest = !!process.env.NODE_TEST_CONTEXT || /\.test\.ts$/.test(process.argv[1] ?? "");

function open(): DatabaseSync {
  if (isTest && dataDir === path.resolve("data")) throw new Error("A test tried to open the real data folder. Set JOBTRACK_DATA before importing anything that reads it.");
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const file = path.join(dataDir, "jobtrack.db");
  const db = new DatabaseSync(file);
  chmodSync(file, 0o600);
  db.exec("pragma journal_mode = wal; pragma foreign_keys = on; pragma busy_timeout = 3000;");
  db.exec(SCHEMA);
  // Added after version 1.1, so an older database gains them here.
  const columns = db.prepare("pragma table_info(jobs)").all().map((c) => c.name);
  for (const c of ["assess_by", "assessed_on"])
    if (!columns.includes(c)) db.exec(`alter table jobs add column ${c} text not null default ''`);
  if (!db.prepare("pragma table_info(cvs)").all().some((c) => c.name === "plan")) db.exec("alter table cvs add column plan text not null default ''");
  if (!db.prepare("select 1 from templates").get()) seed(db);
  // Work that was running when the app last closed will never finish.
  db.prepare("update jobs set busy = '', error = 'The app closed before this finished. Try again.' where busy <> ''").run();
  for (const [table, column] of [["replies", "reply"], ["preps", "prep"]])
    db.prepare(`update ${table} set ${column} = json_set(${column}, '$.writing', json('false'), '$.error', 'The app closed before this finished. Try again.')
      where json_extract(${column}, '$.writing')`).run();
  db.exec("update found set job = json_set(job, '$.asked', json('false')) where json_extract(job, '$.asked')");
  db.exec("delete from checks where json_extract(run, '$.finishedAt') = ''");
  return db;
}

function seed(db: DatabaseSync) {
  const own = path.resolve("private/seed.json");
  const file = !process.env.JOBTRACK_DEMO && existsSync(own) ? own : path.resolve("seed/demo.json");
  const data: Seed = JSON.parse(readFileSync(file, "utf8"));
  db.exec("begin");
  try {
    db.prepare("insert into settings values ('contact', ?)").run(JSON.stringify(data.contact));
    if (data.visa) db.prepare("insert into settings values ('visa', ?)").run(JSON.stringify(data.visa));
    data.answers?.forEach((a, i, list) =>
      db.prepare("insert into answers values (?,?,?,?)").run(newId(), list.length - i, a.question, a.answer));
    let n = 0;
    data.entries.forEach((e, i) => {
      db.prepare("insert into entries values (?,?,?,?,?,?,?,?,?)").run(
        e.id, i, e.kind, e.title, e.org ?? "", e.location ?? "", e.dates ?? "", e.right ?? "", JSON.stringify(e.links ?? []));
      for (const f of e.facts)
        db.prepare("insert into facts values (?,?,?,?,?,?)").run(f.id, n++, e.id, f.text, f.confirmed === false ? 0 : 1, f.note ?? "");
    });
    data.templates.forEach((t, i) =>
      db.prepare("insert into templates values (?,?,?,?)").run(t.id, i, t.name, JSON.stringify(t.doc)));
    db.exec("commit");
  } catch (e) {
    db.exec("rollback");
    throw e;
  }
}

// Kept on globalThis so a code reload in development doesn't open a second connection.
const store = globalThis as typeof globalThis & { jobtrackDb?: DatabaseSync };
const db = () => (store.jobtrackDb ??= open());

type Row = Record<string, string | number | null>;
const all = (sql: string, ...args: (string | number)[]) => db().prepare(sql).all(...args) as Row[];
const get = (sql: string, ...args: (string | number)[]) => db().prepare(sql).get(...args) as Row | undefined;
const run = (sql: string, ...args: (string | number | null)[]) => db().prepare(sql).run(...args);
const json = <T>(v: string | number | null) => JSON.parse(String(v)) as T;

// Profile
export const contact = () => json<Contact>(get("select value from settings where key = 'contact'")!.value);
export const saveContact = (c: Contact) => run("update settings set value = ? where key = 'contact'", JSON.stringify(c));

export const visa = (): Visa | null => {
  const r = get("select value from settings where key = 'visa'");
  return r ? json<Visa>(r.value) : null;
};
export const saveVisa = (v: Visa) => run("insert or replace into settings values ('visa', ?)", JSON.stringify(v));

/** What he is looking for, or null until he has said. */
export const wants = (): Wants | null => {
  const r = get("select value from settings where key = 'wants'");
  return r ? json<Wants>(r.value) : null;
};
export const saveWants = (w: Wants) => run("insert or replace into settings values ('wants', ?)", JSON.stringify(w));

export const entries = (): Entry[] =>
  all("select * from entries order by position").map((r) => ({
    id: String(r.id), kind: r.kind as Entry["kind"], title: String(r.title), org: String(r.org), location: String(r.location),
    dates: String(r.dates), right: String(r.right_text), links: json(r.links),
  }));
export function addEntry(e: Omit<Entry, "id" | "right" | "links">): string {
  const id = newId();
  run("insert into entries select ?, coalesce(max(position), 0) + 1, ?, ?, ?, ?, ?, '', '[]' from entries", id, e.kind, e.title, e.org, e.location, e.dates);
  return id;
}

export const facts = (): Fact[] =>
  all("select * from facts order by position").map((r) => ({
    id: String(r.id), entryId: String(r.entry_id), text: String(r.text), confirmed: r.confirmed === 1, note: String(r.note),
  }));
export function addFact(entryId: string, text: string, confirmed = true): void {
  run("insert into facts select ?, coalesce(max(position), 0) + 1, ?, ?, ?, '' from facts", newId(), entryId, text, confirmed ? 1 : 0);
}
export const confirmFact = (id: string, yes: boolean) => run("update facts set confirmed = ? where id = ?", yes ? 1 : 0, id);
export const editFact = (id: string, text: string) => run("update facts set text = ? where id = ?", text, id);
export const deleteFact = (id: string) => run("delete from facts where id = ?", id);

export const templates = (): Template[] =>
  all("select * from templates order by position").map((r) => ({ id: String(r.id), name: String(r.name), doc: json(r.doc) }));

// Jobs
const COLUMNS = {
  title: "title", company: "company", location: "location", closes: "closes", url: "url", stage: "stage",
  appliedOn: "applied_on", interviewAt: "interview_at", chasedOn: "chased_on", notes: "notes", busy: "busy", error: "error", fit: "fit", posting: "posting",
  assessBy: "assess_by", assessedOn: "assessed_on",
} as const;
const toJob = (r: Row): Job => ({
  id: String(r.id), title: String(r.title), company: String(r.company), location: String(r.location), closes: String(r.closes),
  url: String(r.url), posting: String(r.posting), stage: r.stage as Job["stage"], appliedOn: String(r.applied_on),
  assessBy: String(r.assess_by), assessedOn: String(r.assessed_on), interviewAt: String(r.interview_at), chasedOn: String(r.chased_on), notes: String(r.notes), fit: r.fit ? json(r.fit) : null,
  busy: r.busy as Job["busy"], error: String(r.error), createdAt: String(r.created_at), updatedAt: String(r.updated_at),
});
export const jobs = () => all("select * from jobs order by created_at desc").map(toJob);
export const job = (id: string) => {
  const r = get("select * from jobs where id = ?", id);
  return r ? toJob(r) : null;
};
export function addJob(posting: string, url = ""): string {
  const id = newId();
  const now = new Date().toISOString();
  run("insert into jobs values (?, '', '', '', '', ?, ?, 'To apply', '', '', '', '', null, '', '', ?, ?, '', '')", id, url, posting, now, today());
  return id;
}
export function updateJob(id: string, changes: Partial<Pick<Job, keyof typeof COLUMNS>>): void {
  const keys = Object.keys(changes) as (keyof typeof COLUMNS)[];
  const values = keys.map((k) => (k === "fit" ? JSON.stringify(changes.fit) : String(changes[k])));
  run(`update jobs set ${keys.map((k) => `${COLUMNS[k]} = ?`).join(", ")}, updated_at = ? where id = ?`, ...values, today(), id);
}
export const deleteJob = (id: string) => run("delete from jobs where id = ?", id);

export const questions = (jobId?: string): Question[] =>
  (jobId ? all("select * from questions where job_id = ? order by position", jobId) : all("select * from questions order by position")).map((r) => ({
    id: String(r.id), jobId: String(r.job_id), text: String(r.text), hint: String(r.hint), entryId: String(r.entry_id),
    status: r.status as Question["status"],
  }));
export function replaceQuestions(jobId: string, list: { text: string; hint: string; entryId: string }[]): void {
  run("delete from questions where job_id = ?", jobId);
  list.forEach((q, i) => run("insert into questions values (?,?,?,?,?,?,'open')", newId(), i, jobId, q.text, q.hint, q.entryId));
}
export const closeQuestion = (id: string, status: "saved" | "no") => run("update questions set status = ? where id = ?", status, id);

const toCv = (r: Row): Cv => ({
  templateId: String(r.template_id), doc: json(r.doc), pages: Number(r.pages), leftOut: json(r.left_out), plan: r.plan ? json(r.plan) : null, updatedAt: String(r.updated_at),
});
export const cv = (jobId: string) => {
  const r = get("select * from cvs where job_id = ?", jobId);
  return r ? toCv(r) : null;
};
export const cvs = () => new Map(all("select * from cvs").map((r) => [String(r.job_id), toCv(r)]));
export function saveCv(jobId: string, c: Omit<Cv, "updatedAt">): void {
  run("insert or replace into cvs (job_id, template_id, doc, pages, left_out, updated_at, plan) values (?,?,?,?,?,?,?)",
    jobId, c.templateId, JSON.stringify(c.doc), c.pages, JSON.stringify(c.leftOut), new Date().toISOString(), c.plan ? JSON.stringify(c.plan) : "");
}

export function visaChoice(jobId: string): VisaChoice {
  const r = get("select choice from visa_choices where job_id = ?", jobId);
  return r ? json(r.choice) : { setAside: false, sponsor: null, noneOfThese: false };
}
export const saveVisaChoice = (jobId: string, change: Partial<VisaChoice>) =>
  run("insert or replace into visa_choices values (?, ?)", jobId, JSON.stringify({ ...visaChoice(jobId), ...change }));

export const letter = (jobId: string): Letter | null => {
  const r = get("select letter from letters where job_id = ?", jobId);
  return r ? json(r.letter) : null;
};
export const saveLetter = (jobId: string, l: Omit<Letter, "updatedAt">) =>
  run("insert or replace into letters values (?, ?)", jobId, JSON.stringify({ ...l, updatedAt: new Date().toISOString() }));

// Answers to one job's application questions, newest first
const toReply = (r: Row): Reply => ({ ...json<Omit<Reply, "id" | "jobId">>(r.reply), id: String(r.id), jobId: String(r.job_id) });
export const replies = (jobId: string): Reply[] => all("select * from replies where job_id = ? order by position desc", jobId).map(toReply);
export const reply = (id: string) => {
  const r = get("select * from replies where id = ?", id);
  return r ? toReply(r) : null;
};
export function addReply(jobId: string, r: Omit<Reply, "id" | "jobId">): string {
  const id = newId();
  run("insert into replies select ?, coalesce(max(position), 0) + 1, ?, ? from replies", id, jobId, JSON.stringify(r));
  return id;
}
export function updateReply(id: string, change: Partial<Omit<Reply, "id" | "jobId">>): void {
  const old = reply(id);
  if (old) run("update replies set reply = ? where id = ?", JSON.stringify({ ...old, ...change, id: undefined, jobId: undefined }), id);
}
export const deleteReply = (id: string) => run("delete from replies where id = ?", id);

// Interview questions, newest first. Questions added together keep their order.
const toPrep = (r: Row): Prep => ({ ...json<Omit<Prep, "id" | "jobId">>(r.prep), id: String(r.id), jobId: String(r.job_id) });
export const preps = (jobId: string): Prep[] => all("select * from preps where job_id = ? order by position desc", jobId).map(toPrep);
export const prep = (id: string) => {
  const r = get("select * from preps where id = ?", id);
  return r ? toPrep(r) : null;
};
const NEW_PREP = { question: "", why: "", suggested: false, open: "", points: [], followUp: "", ask: "", notes: "", facts: [], accepted: false, writing: false, error: "" };
export function addPreps(jobId: string, list: Partial<Omit<Prep, "id" | "jobId">>[]): string[] {
  return list.toReversed().map((p) => {
    const id = newId();
    run("insert into preps select ?, coalesce(max(position), 0) + 1, ?, ? from preps", id, jobId, JSON.stringify({ ...NEW_PREP, ...p }));
    return id;
  }).toReversed();
}
export function updatePrep(id: string, change: Partial<Omit<Prep, "id" | "jobId">>): void {
  const old = prep(id);
  if (old) run("update preps set prep = ? where id = ?", JSON.stringify({ ...old, ...change, id: undefined, jobId: undefined }), id);
}
export const deletePrep = (id: string) => run("delete from preps where id = ?", id);

// Saved answers, newest first
export const answers = (): Answer[] =>
  all("select * from answers order by position desc").map((r) => ({ id: String(r.id), question: String(r.question), answer: String(r.answer) }));
export function addAnswers(list: Omit<Answer, "id">[]): void {
  for (const a of list.toReversed())
    run("insert into answers select ?, coalesce(max(position), 0) + 1, ?, ? from answers", newId(), a.question, a.answer);
}
export const editAnswer = (a: Answer) => run("update answers set question = ?, answer = ? where id = ?", a.question, a.answer, a.id);
export const deleteAnswer = (id: string) => run("delete from answers where id = ?", id);

// Find jobs. Each row is one record kept as JSON, in the order it was added.
function records<T extends { id: string }>(table: "companies" | "found" | "checks", column: "company" | "job" | "run") {
  const read = (r: Row): T => ({ ...json<T>(r[column]), id: String(r.id) });
  return {
    all: () => all(`select * from ${table} order by position`).map(read),
    last: () => {
      const r = get(`select * from ${table} order by position desc limit 1`);
      return r ? read(r) : null;
    },
    remove: (id: string) => run(`delete from ${table} where id = ?`, id),
    add: (item: Omit<T, "id">) => {
      const id = newId();
      run(`insert into ${table} select ?, coalesce(max(position), 0) + 1, ? from ${table}`, id, JSON.stringify(item));
      return id;
    },
    update: (id: string, change: Partial<Omit<T, "id">>) => {
      const old = get(`select * from ${table} where id = ?`, id);
      if (!old) throw new Error(`Nothing in ${table} is called ${id}`);
      run(`update ${table} set ${column} = ? where id = ?`, JSON.stringify({ ...read(old), ...change, id: undefined }), id);
    },
  };
}
export const { all: companies, add: addCompany, update: updateCompany } = records<Company>("companies", "company");
export const { all: foundJobs, add: addFound, update: updateFound, remove: deleteFound } = records<FoundJob>("found", "job");
export const { all: checks, last: lastCheck, add: addCheck, update: updateCheck } = records<Check>("checks", "run");
