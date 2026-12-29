/**
 * Many companies post jobs through the same few careers systems, and those publish each job as data.
 * It says for certain when a job has closed, and works where the page itself needs JavaScript.
 * The addresses were learned from career-ops (MIT): https://github.com/career-ops-hq/career-ops
 */

export type Reading = { title: string; places: string[]; contract: string; /** YYYY-MM-DD or empty. */ until: string; /** Parts of the description, as HTML. */ html: string[] };
/** `read` gives null when the answer doesn't settle anything, so the page should be tried instead. */
export type Feed = { url: string; read: (status: number, body: unknown) => Reading | "gone" | null };

type Json = { [key: string]: unknown };
const object = (v: unknown): Json => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Json) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const date = (v: unknown) => /^\d{4}-\d\d-\d\d/.exec(text(v))?.[0] ?? "";
const reading = (r: { title: unknown; places?: unknown[]; contract?: unknown; until?: unknown; html: unknown[] }): Reading =>
  ({ title: text(r.title), places: (r.places ?? []).map(text).filter(Boolean), contract: text(r.contract), until: date(r.until), html: r.html.map(text).filter(Boolean) });

/** One part of a path, written "@" below. Anything else in a link never reaches the address that is asked. */
const PART = "([A-Za-z0-9_-][A-Za-z0-9._-]*)";
const path = (pattern: string) => new RegExp(`^${pattern.replaceAll("@", PART)}/?$`);

function greenhouse(board: string, id: string): Feed {
  return {
    url: `https://boards-api.greenhouse.io/v1/boards/${board}/jobs/${id}`,
    read: (status, body) => {
      const j = object(body);
      if (status === 404) return "gone";
      return status === 200 ? reading({ title: j.title, places: [object(j.location).name], until: j.application_deadline, html: [j.content] }) : null;
    },
  };
}

function workable(account: string, id: string): Feed {
  return {
    url: `https://apply.workable.com/api/v2/accounts/${account}/jobs/${id}`,
    read: (status, body) => {
      const j = object(body);
      if (status === 404) return "gone";
      const at = object(j.location);
      return status === 200 && j.state === "published"
        ? reading({ title: j.title, places: [[at.city, at.country].map(text).filter(Boolean).join(", ")], html: [j.description, j.requirements, j.benefits] }) : null;
    },
  };
}

/** Lever leaves some open jobs out of its data, so a missing one settles nothing. */
function lever(host: string, company: string, id: string): Feed {
  return {
    url: `https://api.${host}/v0/postings/${company}/${id}`,
    read: (status, body) => {
      const j = object(body);
      const about = object(j.categories);
      return status === 200 ? reading({
        title: j.text, places: [about.location], contract: about.commitment,
        html: [j.description, ...list(j.lists).map(object).map((l) => `<p>${text(l.text)}</p><ul>${text(l.content)}</ul>`), j.additional],
      }) : null;
    },
  };
}

/** Ashby only publishes a company's whole list, which can leave out a job that is still open. */
function ashby(company: string, id: string): Feed {
  return {
    url: `https://api.ashbyhq.com/posting-api/job-board/${company}`,
    read: (status, body) => {
      const j = list(object(body).jobs).map(object).find((x) => x.id === id);
      return status === 200 && j ? reading({ title: j.title, places: [j.location], contract: j.employmentType, html: [j.descriptionHtml] }) : null;
    },
  };
}

function smartRecruiters(company: string, id: string): Feed {
  return {
    url: `https://api.smartrecruiters.com/v1/companies/${company}/postings/${id}`,
    read: (status, body) => {
      const j = object(body);
      if (status !== 200 || String(j.id) !== id) return null;
      if (j.active === false) return "gone";
      const at = object(j.location);
      const parts = object(object(j.jobAd).sections);
      return reading({
        title: j.name, places: [[at.city, at.country].map(text).filter(Boolean).join(", ")], contract: object(j.typeOfEmployment).label,
        html: ["companyDescription", "jobDescription", "qualifications", "additionalInformation"].map((k) => object(parts[k]).text),
      });
    },
  };
}

function workday(host: string, site: string, job: string): Feed {
  return {
    url: `https://${host}/wday/cxs/${host.split(".")[0].replaceAll("-", "_")}/${site}/job/${job}`,
    read: (status, body) => {
      const j = object(body);
      // A job that was taken down is refused with this code. Any other refusal is about us.
      if (status === 404 || (status === 403 && j.errorCode === "S22")) return "gone";
      const i = object(j.jobPostingInfo);
      return status === 200 ? reading({ title: i.title, places: [i.location, ...list(i.additionalLocations)], contract: i.timeType, until: i.endDate, html: [i.jobDescription] }) : null;
    },
  };
}

function oracle(host: string, site: string, id: string): Feed {
  return {
    url: `https://${host}/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id=%22${id}%22,siteNumber=${site}`,
    read: (status, body) => {
      const j = object(list(object(body).items)[0]);
      return status === 200 && text(j.Title) ? reading({
        title: j.Title, places: [j.PrimaryLocation], until: j.ExternalPostedEndDate,
        html: [j.ExternalDescriptionStr, j.ExternalResponsibilitiesStr, j.ExternalQualificationsStr, j.CorporateDescriptionStr],
      }) : null;
    },
  };
}

/** Where the job behind a link is published as data, or null when its site isn't one of these. */
export function feedOf(link: string): Feed | null {
  const url = URL.parse(link);
  if (url?.protocol !== "https:") return null;
  const { hostname: host, pathname, searchParams } = url;
  const found = (pattern: string) => path(pattern).exec(pathname)?.slice(1);
  let m: string[] | undefined;
  if (/^(job-)?boards(\.eu)?\.greenhouse\.io$/.test(host)) {
    if ((m = found("/@/jobs/(\\d+)"))) return greenhouse(m[0], m[1]);
    const [board, id] = [searchParams.get("for") ?? "", searchParams.get("token") ?? ""];
    return pathname.startsWith("/embed/job_app") && path("@").test(board) && /^\d+$/.test(id) ? greenhouse(board, id) : null;
  }
  if (host === "apply.workable.com") return (m = found("/@/j/@(?:/apply)?")) && m[0] !== "api" ? workable(m[0], m[1]) : null;
  if (/^jobs\.(eu\.)?lever\.co$/.test(host)) return (m = found("/@/@(?:/apply)?")) ? lever(host.slice(5), m[0], m[1]) : null;
  if (host === "jobs.ashbyhq.com") return (m = found("/@/@(?:/application)?")) ? ashby(m[0], m[1]) : null;
  if (host === "jobs.smartrecruiters.com") return (m = found("/@/(\\d+)(?:-[^/]*)?")) ? smartRecruiters(m[0], m[1]) : null;
  if (/^[\w-]+\.wd[\w-]*\.myworkdayjobs\.com$/.test(host)) return (m = found("(?:/[a-z]{2}-[A-Z]{2})?/@/job/((?:[\\w.,()%-]+/)*[\\w.,()%-]+?)(?:/apply)?")) && !m[1].includes("..") && !/%2f/i.test(m[1]) ? workday(host, m[0], m[1]) : null;
  if (/^[\w.-]+\.oraclecloud\.com$/.test(host)) return (m = found("/hcmUI/CandidateExperience/[\\w-]+/sites/@/job/(\\d+)")) ? oracle(host, m[0], m[1]) : null;
  return null;
}

/** Companies that show Greenhouse jobs on their own site leave its number in the link. This finds which company it belongs to. */
export function greenhouseLookup(link: string): string | null {
  const id = URL.parse(link)?.searchParams.get("gh_jid") ?? "";
  return /^\d+$/.test(id) ? `https://boards.greenhouse.io/embed/job_app?token=${id}` : null;
}

/** The site behind an address. Companies on the same job site share one, such as every one on myworkdayjobs.com. */
export function siteOf(url: string): string {
  const parts = new URL(url).hostname.split(".");
  return parts.slice(/^(co|com|org|net|ac|gov)$/.test(parts.at(-2) ?? "") ? -3 : -2).join(".");
}
