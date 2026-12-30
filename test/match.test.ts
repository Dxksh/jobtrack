import assert from "node:assert/strict";
import { test } from "node:test";
import { graduationYear, judge, kindOf, roleOf, tooSenior, type Judged } from "../lib/match.ts";
import { addMonths } from "../lib/dates.ts";
import { noVisaNeeded, placeOf } from "../lib/places.ts";
import type { Entry, Wants } from "../lib/types.ts";

const WANTS: Wants = {
  roles: ["Consultant", "Software engineer", "AI engineer", "Product analyst", "Financial analyst", "Mobile developer"],
  places: ["Leeds", "London", "Remote in the UK", "Toronto", "Remote anywhere", "Rest of the UK"],
  kinds: ["scheme", "permanent", "contract", "internship"],
  minPay: 30_000,
};
const ABOUT = { visaEnds: "2028-06-30", graduated: 2025, today: "2026-12-22", rules: [] };
const job = (change: Partial<Parameters<typeof judge>[0]> = {}) => ({ title: "Graduate Software Engineer", places: ["Leeds, United Kingdom"], type: "", pay: "", posted: "", posting: "", ...change });
const kept = (change: Partial<Parameters<typeof judge>[0]> = {}, about = ABOUT): Judged => {
  const j = judge(job(change), WANTS, about);
  if ("dropped" in j) assert.fail(`dropped: ${j.dropped}`);
  return j;
};
const role = (title: string, text = "") => roleOf(title, text, WANTS.roles)?.name;

test("senior and manager titles are dropped, graduate ones are not", () => {
  for (const t of ["Senior Software Engineer", "Staff Engineer", "Principal Consultant", "Lead Developer", "Director of Data", "Head of AI", "VP, Technology", "Product Manager", "Associate Product Manager", "Software Engineer III"])
    assert.ok(tooSenior(t), t);
  for (const t of ["Graduate Management Consultant", "Future Leaders Graduate Programme", "Graduate Software Engineer"]) assert.ok(!tooSenior(t), t);
});

test("titles are matched to the roles he typed", () => {
  const cases: [string, string | undefined][] = [
    ["Graduate Technology Consultant", "consulting"], ["Associate Consultant", "consulting"], ["Software Engineer", "software"], ["Backend Developer", "software"],
    ["AI Engineer", "AI"], ["Machine Learning Engineer", "AI"], ["Digital Product Analyst", "product"], ["Graduate Product Development Programme", "product"],
    ["Full Stack Engineer", "full-stack"], ["iOS Developer", "mobile"], ["Quantitative Analyst", "finance"], ["Digital Analyst 2027", "technology"],
    ["Graduate Programme", "early careers"], ["Graduate Scheme 2027", "early careers"], ["2027 Analyst Programme", "early careers"], ["Off-cycle Internship", "early careers"],
    ["Early Careers Program", "early careers"], ["Forward Deployed Engineer - New Grad", "early careers"], ["Graduate Development Programme - Technology", "technology"],
    ["Analyst", undefined], ["Associate", undefined], ["AI Sales Executive", undefined], ["AI Sales Engineer", undefined], ["Graduate Recruitment Consultant", undefined],
    ["Graduate Civil Engineering Scheme", undefined], ["Digital Marketing Graduate", undefined], ["Business Developer", undefined], ["Production Operative", undefined],
    ["Graduate Quantity Surveyor", undefined], ["Graduate Acoustic Consultant", undefined], ["Junior Hydrogeology Consultant", undefined], ["Junior Cost Consultant", undefined],
    ["Equities (Sales and Trading) Quantitative Strats Internship", "finance"], ["Sales Analyst", undefined],
    ["Software Engineer Graduate Apprenticeship", undefined], ["Undergraduate Software Placement", undefined], ["PhD Graduate Consultant", undefined], ["Graduate Consultant, MSc or PhD", "consulting"],
    ["Early Careers Talent Community", undefined], ["Early Careers - Register your interest", undefined], ["Graduate Field Service Trainee", undefined],
  ];
  for (const [title, wanted] of cases) assert.equal(role(title), wanted, title);
});

test("a role he typed that has no rules of its own is matched word for word", () => {
  assert.equal(roleOf("Junior Games Tester", "", ["Games tester"])?.name, "Games tester");
  assert.equal(roleOf("Software Engineer", "", ["Games tester"]), null);
});

test("product development means technology products", () => {
  assert.equal(role("Product Development Technologist, Food"), undefined);
  assert.equal(role("Product Development Associate", "You will taste recipes, test ingredients and check packaging."), undefined);
  assert.equal(role("Product Development Associate", "You will plan our app with software engineers, and test the packaging of releases."), "product");
});

test("a scheme or a plain consultant job is placed by how much technology its posting mentions", () => {
  const grade = (title: string, text: string) => roleOf(title, text, WANTS.roles)?.grade;
  const tech = "You will learn Python and SQL, build software in the cloud, and work with developers.";
  const other = "You will visit customers and learn how our depots run.";
  assert.equal(grade("Graduate Scheme", ""), null);
  assert.equal(grade("Graduate Scheme", tech), 0.85);
  assert.equal(grade("Graduate Scheme", other), 0.3);
  assert.equal(grade("Graduate Consultant", tech), 1);
  assert.equal(grade("Graduate Consultant", other), 0.3);
  assert.equal(grade("Graduate Consultant", ""), null);
  assert.equal(grade("Graduate Technology Consultant", other), 1);
});

test("finance roles need Python or SQL, once the posting is known", () => {
  assert.equal(role("Financial Analyst", "You will use Python."), "finance");
  assert.equal(role("Financial Analyst", "You will use a calculator."), undefined);
  assert.equal(role("Financial Analyst"), "finance");
});

test("places", () => {
  const place = (...p: string[]) => { const r = placeOf(p, WANTS.places); return r && [r.grade, r.uk]; };
  assert.deepEqual(place("Leeds, United Kingdom"), [1, true]);
  assert.deepEqual(place("London"), [0.9, true]);
  assert.deepEqual(place("Sheffield, England"), [0.7, true]);
  assert.deepEqual(place("Belfast, Northern Ireland"), [0.7, true]);
  assert.deepEqual(place("Remote - UK"), [0.9, true]);
  assert.deepEqual(place("Toronto, Canada"), [0.9, false]);
  assert.deepEqual(place("Remote, Worldwide"), [0.8, null]);
  assert.deepEqual(place("Remote"), [0.5, null]);
  assert.deepEqual(place("Leeds · United Kingdom"), [1, true]);
  assert.deepEqual(place("Europe-Remote"), [0.8, null]);
  assert.equal(place("Poland - Warsaw; Remote"), null, "remote inside another country");
  assert.equal(place("Latinoamérica; Remote"), null);
  assert.deepEqual(placeOf(["Zürich, Switzerland"], ["Zurich"])?.grade, 1);
  assert.deepEqual(place("Paris, France", "London"), [0.9, true]);
  assert.deepEqual(place("New York / London"), [0.9, true]);
  assert.deepEqual(place("London, Paris, France"), [0.9, true]);
  assert.deepEqual(place("Toronto"), [0.9, false]);
  for (const p of ["Paris, France", "London, Ontario, Canada", "Leeds, AL", "Remote, United States", "Sydney, New South Wales, Australia", "Dublin, Ireland", "Berlin", "Bengaluru"]) assert.equal(place(p), null, p);
  assert.deepEqual(place(), [null, null]);
  assert.deepEqual(place("Head office"), [null, null]);
});

test("a place he hasn’t listed is not offered", () => {
  assert.equal(placeOf(["Sheffield, UK"], ["London"]), null);
  assert.equal(placeOf(["Toronto, Canada"], ["London", "Rest of the UK"]), null);
  assert.equal(placeOf(["Remote, UK"], ["London"]), null);
});

test("kinds of job", () => {
  const kind = (title: string, text = "", type = "") => { const k = kindOf(title, text, type); return k && [k.name, k.grade]; };
  assert.deepEqual(kind("Technology Graduate Programme"), ["scheme", 1]);
  assert.deepEqual(kind("Software Engineer", "This is a permanent role."), ["permanent", 0.9]);
  assert.deepEqual(kind("Software Engineer", "A 12-month fixed-term contract."), ["contract", 0.7]);
  assert.deepEqual(kind("Off-cycle Internship", "It typically lasts twelve months."), ["internship", 0.7]);
  assert.deepEqual(kind("Software Engineer, Summer Internship"), ["internship", 0.5]);
  assert.deepEqual(kind("Software Internship", "The internship lasts 12 weeks."), ["internship", 0.3]);
  assert.deepEqual(kind("Software Engineer", "A 3 month contract."), ["contract", 0.3]);
  assert.equal(kind("Software Engineer", "You will manage supplier contracts."), null);
  assert.equal(kind("Internal Tools Engineer"), null);
});

test("dropped jobs say why", () => {
  const why = (change: Parameters<typeof job>[0], wants = WANTS) => { const j = judge(job(change), wants, ABOUT); return "dropped" in j ? j.dropped : ""; };
  assert.equal(why({ title: "Senior Engineer" }), "senior");
  assert.equal(why({ title: "Nurse" }), "role");
  assert.equal(why({ places: ["Paris, France"] }), "place");
  assert.equal(why({ title: "Software Internship" }, { ...WANTS, kinds: ["scheme"] }), "kind");
  assert.equal(why({ title: "Software Engineer" }, { ...WANTS, kinds: ["scheme"] }), "");
});

test("a job he can’t have is hidden with the exact sentence", () => {
  const text = "Join our team. You must be a British national. We use Python.";
  assert.deepEqual(kept({ posting: text }).hidden, { say: "Only for British nationals", quote: "You must be a British national." });
  assert.equal(kept({ posting: "You must have a permanent right to work in the UK." }).hidden?.say, "Needs a permanent right to work");
  assert.equal(kept({ places: ["Toronto"], posting: "Open to UAE Nationals only." }).hidden?.say, "Only for UAE Nationals");
  assert.equal(kept({ posting: "You do not need to be a British national." }).hidden, null);
  assert.equal(kept({ posting: "You must have the right to work in the UK." }).hidden, null);
});

test("without a visa, British and permanent rules don’t apply", () => {
  const about = { ...ABOUT, visaEnds: "" };
  assert.equal(kept({ posting: "You must be a British national." }, about).hidden, null);
  assert.equal(kept({ posting: "We cannot sponsor visas." }, about).warnings.length, 0);
  assert.equal(kept({ places: ["Toronto"], posting: "Open to UAE Nationals only." }, about).hidden?.say, "Only for UAE Nationals");
});

test("warnings keep the job on the list", () => {
  const says = (text: string, about = ABOUT) => { const j = kept({ posting: text }, about); assert.equal(j.hidden, null, text); return j.warnings.map((w) => w.say).join(" | "); };
  assert.match(says("We cannot sponsor visas."), /can’t sponsor/);
  assert.match(says("You need SC clearance."), /security clearance/);
  assert.match(says("Some roles may require you to be a British national."), /British nationals/);
  assert.match(says("You must be graduating in 2026."), /graduation year/);
  assert.match(says("Applicants on a Graduate visa should tell us."), /Graduate visa/);
  assert.equal(says("We build apps."), "");
  const rules = [{ say: "They ask about past visas.", link: "https://example.com", checked: "2026-12-20" }];
  assert.deepEqual(kept({}, { ...ABOUT, rules } as never).warnings, [{ say: "They ask about past visas.", link: "https://example.com" }]);
});

test("an old posting goes last with a warning, and a very old one is dropped", () => {
  const old = (posted: string) => judge({ ...job(), posted }, WANTS, ABOUT);
  assert.deepEqual(old("2024-11-01"), { dropped: "old" });
  const may = old("2026-05-01") as Judged;
  assert.equal(may.lower, true);
  assert.match(may.warnings[0].say, /posted in May 2026/);
  assert.equal((old("2026-11-01") as Judged).lower, false);
  assert.equal((old("") as Judged).lower, false);
});

test("only a graduation year that leaves him out moves a job down", () => {
  assert.equal(kept({ posting: "You must be graduating in 2026." }).lower, true);
  assert.equal(kept({ posting: "You need SC clearance." }).lower, false);
});

test("a permanent job that pays too little to sponsor has a warning", () => {
  const low = (change: Parameters<typeof job>[0]) => kept(change).warnings.some((w) => /too low to sponsor/.test(w.say));
  assert.ok(low({ posting: "Salary: £32,000 a year." }));
  assert.ok(!low({ posting: "Salary: £32,000 to £39,000 a year." }));
  assert.ok(!low({ posting: "Salary: £39,000 a year." }));
  assert.ok(!low({ posting: "A competitive salary." }));
  assert.ok(low({ pay: "£31,000 a year" }), "pay the source gave");
  assert.ok(!low({ title: "Software Internship", posting: "Salary: £25,000 a year." }));
  assert.ok(!low({ places: ["Toronto"], posting: "Salary: £25,000 a year." }));
});

test("sponsorship only matters in the UK, for jobs that outlast the visa", () => {
  assert.equal(kept({}).sponsorship.matters, true);
  assert.equal(kept({ places: ["Toronto"] }).sponsorship.matters, false);
  assert.equal(kept({ places: ["Toronto"] }).abroad, "visa");
  assert.equal(kept({}).abroad, false);
  assert.equal(kept({ title: "Software Engineer", posting: "A 12-month fixed-term contract." }).sponsorship.matters, false);
  assert.equal(kept({ title: "Software Engineer", posting: "A 24-month fixed-term contract." }).sponsorship.matters, true);
  assert.equal(kept({ title: "Software Engineer", posting: "A fixed-term contract." }).sponsorship.matters, true);
});

test("his graduation year comes from his latest education", () => {
  const entry = (kind: Entry["kind"], dates: string) => ({ kind, dates }) as Entry;
  assert.equal(graduationYear([entry("education", "2010 – June 2019"), entry("education", "Sept 2019 – July 2023"), entry("experience", "2024 – Present")]), 2023);
  assert.equal(graduationYear([]), 0);
});

test("a place abroad where he can already work needs no visa", () => {
  const settled = (places: string[]) => judge(job({ places }), { ...WANTS, settled: ["Toronto"] }, ABOUT) as Judged;
  assert.equal(settled(["Toronto, Canada"]).abroad, "settled");
  assert.equal(settled(["Toronto, Canada"]).sponsorship.matters, false);
  assert.equal(settled(["Leeds, UK"]).abroad, false);
  assert.equal(noVisaNeeded(["Toronto, ON, Canada"], ["Toronto"]), true);
  for (const [places, list] of [[["Toronto; Leeds, UK"], ["Toronto"]], [["Paris, France"], ["Toronto"]], [["Toronto"], []], [[], ["Toronto"]], [["Leeds"], ["Leeds"]]]) assert.equal(noVisaNeeded(places, list), false, places[0]);
});

test("a job listed for months says so, but a scheme gets longer", () => {
  const said = (title: string, posted: string, posting: string) => kept({ title, posted, posting }).warnings.map((w) => w.say).join();
  const long = addMonths(ABOUT.today, -4);
  assert.match(said("Software Engineer", long, "Build software."), /aren’t really hiring/);
  assert.equal(said("Graduate Software Engineer", long, "Build software."), "");
  assert.match(said("Graduate Software Engineer", addMonths(ABOUT.today, -8), ""), /may have closed/);
});

test("a job that prefers UAE Nationals goes after the others", () => {
  assert.equal(kept({ title: "Graduate Software Engineer (UAE Nationals Preferred)" }).lower, true);
});

test("architecture schemes count as technology, but only for juniors and never buildings", () => {
  const role = (title: string) => roleOf(title, "", ["Technology consultant"])?.name ?? null;
  for (const t of ["Enterprise Architecture Graduate Programme", "Graduate Solutions Architect", "Associate Solutions Architect"]) assert.equal(role(t), "architecture", t);
  for (const t of ["Solutions Architect", "Graduate Architect", "Graduate Landscape Architect"]) assert.equal(role(t), null, t);
  assert.equal(role("Enterprise Systems Graduate"), "technology");
});

test("a graduate page a company reuses every year isn't thrown away for its date", () => {
  const seen = (title: string, onOwnSite: boolean) => judge({ ...job(), title, posted: "2021-07-01", posting: "Build software." }, WANTS, { ...ABOUT, onOwnSite });
  const reused = seen("Software Engineer, New Grad", true) as Judged;
  assert.deepEqual([reused.lower, reused.kind?.label, reused.warnings.map((w) => w.say)], [false, "Graduate job", ["This page was first put up in July 2021. It’s still on their site, but check which year it’s for."]]);
  assert.deepEqual(seen("Software Engineer, New Grad", false), { dropped: "old" });
  assert.deepEqual(seen("Software Engineer", true), { dropped: "old" });
});

test("a part of London is London", () => {
  assert.equal(placeOf(["Canary Wharf, 1 Churchill Place"], ["London"])?.grade, 1);
  assert.equal(placeOf(["Stratford-upon-Avon, Canada"], ["London"]), null);
});
