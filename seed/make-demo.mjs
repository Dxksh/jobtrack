// Builds seed/demo.json: a made-up person, so the app can be shown without anyone's real details.
import { writeFileSync } from "node:fs";
const f = (id, text) => ({ id, text });
const no = (id, text, note) => ({ id, text, confirmed: false, note });
const entries = [
  { id: "about", kind: "about", title: "About you", facts: [f("years", "Two years of experience as a data engineer"), f("work", "Right to work in the UK")] },
  { id: "calder", kind: "experience", title: "Data Engineer", org: "Calder Analytics", location: "Leeds, UK", dates: "Sept 2024 – Present", facts: [
    f("cal-import", "Built a nightly Python import that loads 4 million meter readings into PostgreSQL"),
    f("cal-speed", "Cut the import from 50 minutes to 12 by loading records in batches"),
    f("cal-checks", "Added checks that stop incomplete data from reaching reports"),
    f("cal-aws", "Moved the import from an office server to AWS"),
    no("cal-reports", "Prepared weekly performance reports for clients", "How many clients? An older CV says 10.") ] },
  { id: "library", kind: "experience", title: "IT Support Assistant", org: "Leeds City Library", location: "Leeds, UK", dates: "June 2023 – Aug 2024", facts: [
    f("lib-staff", "Supported 40 staff with computers and accounts"), f("lib-guides", "Wrote the guides that new starters still use") ] },
  { id: "trailmap", kind: "project", title: "Trailmap", right: "2025", facts: [
    f("tr-what", "Built a walking route planner with TypeScript, React, PostgreSQL and AWS"),
    no("tr-group", "Used by a local walking group", "From your 2025 CV.") ] },
  { id: "uni", kind: "education", title: "BSc Computing", org: "University of Leeds", dates: "2020 – 2023", facts: [
    f("uni-grade", "Upper second class honours in BSc Computing"), f("uni-diss", "Dissertation on forecasting energy demand") ] },
  { id: "skills", kind: "skills", title: "Skills", facts: [
    f("sk", "Python, SQL, TypeScript, React, PostgreSQL, AWS, Docker, Git"), no("sk-excel", "Uses Excel", "What level are you?") ] },
];
const at = Object.fromEntries(entries.map((e) => [e.id, e]));
let n = 0;
const line = (text, facts, label) => ({ id: `d${++n}`, ...(label ? { label } : {}), text, facts: facts.split(" ") });
const entry = (id, style, ...lines) => {
  const { title, org = "", location = "", dates = "", right = "", links = [] } = at[id];
  return { entryId: id, style, title, org, location, dates, right, links, lines };
};
const template = (id, name, summary, calder) => ({ id, name, doc: { sections: [
  { id: "summary", title: "Summary", kind: "text", lines: [line(summary, "years uni-grade cal-import cal-checks work")] },
  { id: "experience", title: "Experience", kind: "entries", entries: [entry("calder", "job", ...calder()),
    entry("library", "job", line("Supported 40 staff and wrote the guides that new starters still use", "lib-staff lib-guides"))] },
  { id: "projects", title: "Projects", kind: "entries", entries: [entry("trailmap", "project", line("Built a walking route planner.", "tr-what", "TypeScript, React, PostgreSQL, AWS"))] },
  { id: "skills", title: "Skills", kind: "skills", lines: [line("Python, SQL, TypeScript, React, PostgreSQL, AWS, Docker, Git", "sk", "Technical")] },
  { id: "education", title: "Education", kind: "entries", entries: [entry("uni", "education", line("Upper second class honours; dissertation on forecasting energy demand", "uni-grade uni-diss"))] },
] } });
const imports = () => line("Built a nightly Python import that loads 4 million meter readings into PostgreSQL", "cal-import");
const speed = () => line("Cut the import from 50 minutes to 12 by loading records in batches", "cal-speed");
const checks = () => line("Added checks that stop incomplete data from reaching reports", "cal-checks");
const templates = [
  template("data", "Data", "Data engineer with two years of experience building Python imports and the checks that keep reports accurate. BSc Computing graduate with the right to work in the UK.", () => [imports(), speed(), checks()]),
  template("software", "Software", "Engineer with two years of experience building reliable Python systems. BSc Computing graduate with the right to work in the UK.", () => [speed(), imports(), line("Moved the import from an office server to AWS", "cal-aws")]),
];
const contact = { name: "Robin Ashdown", phone: "01632 960123", location: "Leeds, UK", links: [{ label: "robin@example.com", url: "mailto:robin@example.com" }] };
const visa = { name: "Graduate visa", ends: "2028-06-30" };
const answers = [
  { question: "What is your notice period?", answer: "One month." },
  { question: "What are your strengths?", answer: "I keep things simple and I finish them. At Calder Analytics I took over an import that took 50 minutes, found the slow step and cut it to 12.\n\nI also write things down, so other people can run what I build." },
  { question: "Why do you want to work here?", answer: "I have followed Fieldnote since its first release, and I like that a small team looks after the whole product." },
];
writeFileSync(new URL("demo.json", import.meta.url), JSON.stringify({ contact, visa, entries, templates, answers }, null, 1) + "\n");
