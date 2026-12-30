import assert from "node:assert/strict";
import { test } from "node:test";
import { appearsIn } from "../lib/visa.ts";
import { clearance, closesOn, graduation, nationality, payOf, permanentRight, saysClosed, sentences, sponsorship, refusesGraduateVisa } from "../lib/wording.ts";

const each = <T>(cases: [string, T][], read: (text: string) => T) => {
  for (const [text, wanted] of cases) assert.deepEqual(read(text), wanted, text);
};

test("sentences end at full stops, new lines and bullets, and are still the posting's own words", () => {
  assert.deepEqual(sentences("We build apps, e.g. Android ones. You will learn.\n- Python\n• SQL"), ["We build apps, e.g. Android ones.", "You will learn.", "Python", "SQL"]);
  const list = "To apply you must be one of:\n- a British citizen\n- a holder of a valid work visa\n\nBenefits:\n- Lunch";
  assert.equal(sentences(list)[0], "To apply you must be one of: a British citizen; a holder of a valid work visa");
  assert.ok(appearsIn(sentences(list)[0], list));
});

test("a job only for British nationals is told apart from one that mentions them", () => {
  each([
    ["You must be a British national.", "needs"],
    ["Applicants must be sole British citizens due to the nature of the work.", "needs"],
    ["You must hold a British passport.", "needs"],
    ["This role is open to UK nationals only.", "needs"],
    ["We can only accept applications from British citizens.", "needs"],
    ["British citizenship is required.", "needs"],
    ["SC clearance requires you to be a British national.", "needs"],
    ["You must be a British citizen or have indefinite leave to remain.", "needs"],
    ["UK nationals and those with ILR only.", "needs"],
    ["You must be a UK or EU national.", "unclear"],
    ["Candidates should be British citizens.", "unclear"],
    ["Nationality requirement: British", "unclear"],
    ["Eligibility: UK national", "unclear"],
    ["This job is broadly open to the following groups:\n- UK nationals\n- nationals of Commonwealth countries who have the right to work in the UK", "no"],
    ["Some roles may require you to be a British national.", "unclear"],
    ["British nationals preferred.", "unclear"],
    ["You do not need to be a British national.", "no"],
    ["You don’t have to be a British citizen to apply.", "no"],
    ["British citizenship is not required.", "no"],
    ["This role is not limited to British nationals.", "no"],
    ["Applications are not only open to British citizens.", "no"],
    ["You must be a British citizen or have the right to work in the UK.", "no"],
    ["You must hold a valid work visa or British passport.", "no"],
    ["You must be one of:\n- a British citizen\n- a holder of a valid work visa", "no"],
    ["We welcome British citizens and people from everywhere else.", "no"],
    ["You must have a UK National Insurance number.", "no"],
    ["You need to have UK national and international press contacts.", "no"],
    ["You must tell us if you are a British national.", "no"],
    ["You must have the right to work in the UK.", "no"],
  ], (t) => nationality("", t, "British")?.level ?? "no");
});

test("a scheme for UAE Nationals is found in the title or the posting", () => {
  each([
    ["This programme is exclusively for UAE Nationals.", "needs"],
    ["Applicants must be UAE nationals.", "needs"],
    ["The graduate programme is designed for UAE Nationals.", "needs"],
    ["You must be an Emirati with a degree.", "needs"],
    ["Preference will be given to UAE Nationals.", "unclear"],
    ["You do not need to be a UAE national.", "no"],
    ["UAE Nationals are encouraged to apply.", "no"],
    ["Pension contributions are paid for UAE Nationals.", "no"],
    ["We are based in the UAE.", "no"],
  ], (t) => nationality("", t, "UAE")?.level ?? "no");
  assert.deepEqual(nationality("Graduate Trainee (UAE Nationals)", "Join us in Dubai.", "UAE"), { level: "needs", quote: "Graduate Trainee (UAE Nationals)" });
  for (const title of ["Junior Designer UAEN", "Data Graduate (Emiratization)", "Graduate Engineer إماراتيين", "UAE National Graduate Programme"]) assert.equal(nationality(title, "", "UAE")?.level, "needs", title);
  assert.equal(nationality("Graduate Programme (UAE Nationals Preferred)", "", "UAE")?.level, "unclear");
  assert.equal(nationality("Graduate Trainee", "Join us in Dubai.", "UAE"), null);
});

test("a permanent right to work is not the same as a right to work", () => {
  each([
    ["You must have a permanent right to work in the UK.", "needs"],
    ["Applicants must have the permanent, unrestricted right to work in the UK without sponsorship.", "needs"],
    ["You must have indefinite leave to remain.", "needs"],
    ["You must have ILR.", "needs"],
    ["We cannot consider candidates without a permanent right to work.", "needs"],
    ["You must have the right to work in the UK on a permanent basis.", "needs"],
    ["You must have the unrestricted right to work in the UK.", "unclear"],
    ["You must have the right to work in the UK.", "no"],
    ["You do not need a permanent right to work.", "no"],
    ["If you do not have a permanent right to work, we can sponsor you.", "no"],
    ["You must have a permanent right to work or a valid visa.", "no"],
    ["This is a permanent role, right to work in the UK is required.", "no"],
  ], (t) => permanentRight(t)?.level ?? "no");
});

test("offers and refusals of sponsorship", () => {
  each([
    ["We can offer visa sponsorship for this role.", "offers"],
    ["Visa sponsorship is available.", "offers"],
    ["We sponsor Skilled Worker visas.", "offers"],
    ["We offer visa sponsorship and no experience is needed.", "offers"],
    ["We cannot offer visa sponsorship.", "refuses"],
    ["We’re unable to sponsor visas for this role.", "refuses"],
    ["Unfortunately we do not provide sponsorship.", "refuses"],
    ["Sponsorship is not available.", "refuses"],
    ["Visa sponsorship for this role cannot be offered.", "refuses"],
    ["You must have the right to work in the UK without the need for sponsorship.", "refuses"],
    ["No visa sponsorship.", "refuses"],
    ["If you require sponsorship, we will not be able to progress your application.", "refuses"],
    ["We accept people who require visa sponsorship and will provide a skilled worker visa if they meet the Home Office’s eligibility criteria.", "offers"],
    ["If your current right to work is temporary, we are willing to provide sponsorship, subject to meeting all Home Office requirements.", "offers"],
    ["We may provide a skilled worker visa if you meet the Home Office’s eligibility criteria.", "unclear"],
    ["In exceptional cases we provide visa sponsorship if you meet the eligibility criteria.", "unclear"],
    ["We are a licensed sponsor.", "unclear"],
    ["Please tell us if you need visa sponsorship.", "unclear"],
    ["Sponsorship may be available for some roles.", "unclear"],
    ["We sponsor Skilled Worker visas. We cannot sponsor this role.", "unclear"],
    ["You will support Visa card payments.", "silent"],
    ["We offer exam sponsorship.", "silent"],
    ["You will report to the project sponsor.", "silent"],
    ["You must have the right to work in the UK.", "silent"],
  ], (t) => sponsorship(t).says);
});

test("security clearance and years of UK residence", () => {
  each([
    ["You will need to gain SC clearance.", true],
    ["Employment is subject to national security vetting.", true],
    ["You must have been resident in the UK for the last five years.", true],
    ["Security clearance is not required.", false],
    ["No security clearance is needed.", false],
    ["You will build security tools.", false],
  ], (t) => !!clearance(t));
});

test("a graduation year that leaves him out", () => {
  each([
    ["You must be graduating in 2026.", true],
    ["Open to students with an expected graduation date between December 2025 and July 2026.", false],
    ["Open to 2026 graduates.", true],
    ["You graduated in 2024 or 2025.", false],
    ["You will have graduated by summer 2026.", false],
    ["You are graduating in 2026 or within the last three years.", false],
    ["Our 2026 Graduate Programme starts in September 2026.", false],
    ["Graduate Analyst 2026", false],
    ["You must be in your penultimate year of university.", true],
    ["Open to penultimate year students and recent graduates.", false],
    ["You are studying for a degree or have graduated.", false],
  ], (t) => !!graduation(t, 2025));
  assert.equal(graduation("You must be graduating in 2026.", 0), null);
});

test("yearly pay in pounds is read, and other amounts are not mistaken for it", () => {
  const range = (t: string) => { const p = payOf(t); return p && [p.low, p.high]; };
  each<(number | null)[] | null>([
    ["Salary: £37,250 per annum.", [37250, 37250]],
    ["Starting salary of £30,000 to £35,000.", [30000, 35000]],
    ["We pay £30-35k a year.", [30000, 35000]],
    ["Base salary £38,500 plus a £5,000 joining bonus.", [38500, 38500]],
    ["Salary: £38,000 in London, £34,000 elsewhere.", [34000, 38000]],
    ["Pay is £16.50 per hour.", [null, null]],
    ["Salary: AED 15,000 a month.", [null, null]],
    ["We manage £50,000,000 of funds.", null],
    ["You will pay suppliers from a £50,000 budget.", null],
    ["A competitive salary.", null],
  ], range);
  assert.equal(payOf("Pay is £16.50 per hour.")?.said, "£16.50 per hour");
});

test("closing dates", () => {
  each([
    ["Closing date: 9 January 2027", "2027-01-09"],
    ["Applications close on Friday 15th January.", "2027-01-15"],
    ["Apply by January 31, 2027.", "2027-01-31"],
    ["Deadline: 04/01/2027", "2027-01-04"],
    ["The closing date for applications is 2027-02-01.", "2027-02-01"],
    ["Job: Engineer\nListed until: 2027-03-01", "2027-03-01"],
    ["Listed until: 2027-03-01\nClosing date: 9 January 2027", "2027-01-09"],
    ["The programme starts on 1 September 2027.", ""],
    ["Closing date: when filled. The programme starts 1 September 2027.", ""],
    ["Closing date: 45 January 2027", ""],
  ], (t) => closesOn(t, "2026-12-22"));
});

test("a page that says the job has gone", () => {
  each([
    ["This job is no longer available.", true],
    ["Sorry, this position has been filled.", true],
    ["We are no longer accepting applications for this role.", true],
    ["Applications are now closed.", true],
    ["We close applications early if we have enough.", false],
    ["You will help close deals.", false],
  ], saysClosed);
});

test("a very long list is read quickly, and only its short end is joined", () => {
  const started = performance.now();
  assert.ok(sentences("- any of:\n".repeat(20_000)).length > 19_900);
  assert.ok(performance.now() - started < 2_000);
});

test("only a posting that turns away Graduate visas counts as refusing them", () => {
  for (const s of [
    "We do not accept the Graduate Route Visa.", "We can’t accept applicants on a Graduate visa.",
    "We cannot consider applicants on Student, Graduate or other visas that would require sponsorship in the future.",
    "Pay rules mean that we are not able to progress applications from candidates who are currently on graduate visas.",
    "We are unable to accept applications from candidates on dependent visas, or those holding a post-study work visa.",
  ]) assert.ok(refusesGraduateVisa(s), s);
  for (const s of [
    "We accept the Graduate visa.", "You can apply on a Graduate visa.", "We cannot accept requests to sponsor you after your Graduate visa ends.",
    "We can’t accept Student visas, but a Graduate visa is fine.", "We do not accept Graduate visas unless they last two years.", "We cannot consider late applications for our graduate scheme.",
    "We will not take your visa into account.",
  ]) assert.equal(refusesGraduateVisa(s), null, s);
});
