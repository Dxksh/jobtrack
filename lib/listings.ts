/**
 * Reads the jobs a company lists on its own careers system. Being on that list today means a job is open.
 * Most systems hold thousands of jobs, so those that can search are asked for a few words, in the UK.
 * How to ask each one comes from career-ops, used under its MIT licence: see licenses/career-ops.txt.
 */

import { siteOf } from "./boards.ts";
import { addDays } from "./dates.ts";
import type { Listed } from "./online.ts";
import { countryOf } from "./places.ts";

export type Ask = { url: string; body?: unknown };
/** `read` gives null when the answer isn't a list of jobs. `more` is what to ask next. */
type Answer = { jobs: Listed[]; more?: Ask[] } | null;
export type Listing = { asks: Ask[]; read: (body: unknown, ask: Ask) => Answer };

export const CAREERS_SITE = "Careers site";
const MOST_ASKS = 6;
/** Limits on what a site can send for one job, as every rule is then run on it. */
const LONGEST_ADDRESS = 2_000;
const LONGEST_TITLE = 300;
const LONGEST_PLACE = 200;
const MOST_PLACES = 50;

type Json = { [key: string]: unknown };
const object = (v: unknown): Json => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Json) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown) => (typeof v === "string" ? v.replace(/&amp;/g, "&").replace(/<[^<>]*>/g, "").replace(/\s+/g, " ").trim() : typeof v === "number" ? String(v) : "");
const day = (v: unknown) => /^\d{4}-\d\d-\d\d/.exec(text(v))?.[0] ?? (typeof v === "number" ? new Date(v).toISOString().slice(0, 10) : "");
const join = (...parts: unknown[]) => [...new Set(parts.map(text).filter(Boolean))].join(", ");
const inUk = (place: string) => (place && countryOf(place) === "unknown" ? `${place}, UK` : place || "United Kingdom");
const UK = /^(the )?(united kingdom|uk|great britain)\b/i;

type Found = { title: unknown; places: string[]; url: string; type?: unknown; posted?: string };
function jobs(company: string, found: (Found | null)[]): Listed[] {
  return found.flatMap((f) => {
    const title = text(f?.title).slice(0, LONGEST_TITLE);
    const url = URL.parse(f?.url ?? "");
    // German postings end this way, and don't always say where they are.
    if (/\((?:[mwfdgx] ?\/ ?){2}[mwfdgx]\)/i.test(title) && !f?.places.some((p) => countryOf(p) === "uk")) return [];
    if (!f || !title || url?.protocol !== "https:" || url.href.length > LONGEST_ADDRESS) return [];
    return [{ title, company, places: f.places.filter(Boolean).slice(0, MOST_PLACES).map((p) => p.slice(0, LONGEST_PLACE)), url: url.href, ref: url.href, type: text(f.type).slice(0, LONGEST_PLACE), pay: "", posted: f.posted ?? "", from: CAREERS_SITE }];
  });
}

/** Some companies write "Hybrid" as the place, and keep the real one in a field of their own. */
function greenhousePlaces(j: Json): string[] {
  const place = text(object(j.location).name);
  if (place && !/^(hybrid|remote|distributed|in.office|on.?site|[;, ])+$/i.test(place)) return [place];
  const own = list(j.metadata).map(object).find((m) => /location/i.test(text(m.name)) && m.value);
  return own ? (Array.isArray(own.value) ? own.value : [own.value]).map(text) : [place];
}
const greenhouse = (company: string, board: string): Listing => ({
  asks: [{ url: `https://boards-api.greenhouse.io/v1/boards/${board}/jobs` }],
  read: (b) => (!Array.isArray(object(b).jobs) ? null : {
    jobs: jobs(company, list(object(b).jobs).map(object).map((j) => ({ title: j.title, places: greenhousePlaces(j), url: `https://job-boards.greenhouse.io/${board}/jobs/${text(j.id)}`, posted: day(j.first_published) }))),
  }),
});

const lever = (company: string, host: string, board: string): Listing => ({
  asks: [{ url: `https://api.${host}/v0/postings/${board}?mode=json` }],
  read: (b) => (!Array.isArray(b) ? null : {
    jobs: jobs(company, b.map(object).map((j) => {
      const about = object(j.categories);
      return { title: j.text, places: list(about.allLocations).length ? list(about.allLocations).map(text) : [text(about.location)], url: text(j.hostedUrl), type: about.commitment, posted: day(j.createdAt) };
    })),
  }),
});

const ashby = (company: string, board: string): Listing => ({
  asks: [{ url: `https://api.ashbyhq.com/posting-api/job-board/${board}` }],
  read: (b) => (!Array.isArray(object(b).jobs) ? null : {
    jobs: jobs(company, list(object(b).jobs).map(object).filter((j) => j.isListed !== false).map((j) => ({
      title: j.title, places: [text(j.location), ...list(j.secondaryLocations).map((l) => text(object(l).location))], url: `https://jobs.ashbyhq.com/${board}/${text(j.id)}`, type: j.employmentType, posted: day(j.publishedAt),
    }))),
  }),
});

function smartRecruiters(company: string, board: string): Listing {
  const SIZE = 100;
  const page = (offset: number): Ask => ({ url: `https://api.smartrecruiters.com/v1/companies/${board}/postings?country=gb&limit=${SIZE}&offset=${offset}` });
  return {
    asks: [page(0)],
    read: (b, ask) => {
      const { content, totalFound } = object(b);
      if (!Array.isArray(content)) return null;
      const next = Number(new URL(ask.url).searchParams.get("offset")) + SIZE;
      return {
        jobs: jobs(company, content.map(object).map((j) => ({ title: j.name, places: [inUk(text(object(j.location).city))], url: `https://jobs.smartrecruiters.com/${board}/${text(j.id)}`, type: object(j.typeOfEmployment).label, posted: day(j.releasedDate) }))),
        more: Number(totalFound) > next ? [page(next)] : [],
      };
    },
  };
}

const workable = (company: string, board: string): Listing => ({
  asks: [{ url: `https://apply.workable.com/api/v1/widget/accounts/${board}` }],
  read: (b) => (!Array.isArray(object(b).jobs) ? null : {
    jobs: jobs(company, list(object(b).jobs).map(object).map((j) => ({ title: j.title, places: [join(j.city, j.country)], url: `https://apply.workable.com/${board}/j/${text(j.shortcode)}`, type: j.employment_type, posted: day(j.published_on) }))),
  }),
});

/** "Posted 6 Days Ago" as a date. "30+" could be any time, so it gives none. */
function postedOn(said: string, today: string): string {
  if (/today/i.test(said)) return today;
  if (/yesterday/i.test(said)) return addDays(today, -1);
  const days = /(\d+)(\+?) days? ago/i.exec(said);
  return days && !days[2] ? addDays(today, -Number(days[1])) : "";
}
const filtersIn = (facets: unknown) => list(facets).map(object).flatMap((f) => [f, ...list(f.values).map(object).filter((v) => Array.isArray(v.values))]);
/** Each Workday site names its filters its own way, so the one for the UK is found in its answer. Some only list towns. */
function ukFilter(facets: unknown): Record<string, string[]> | null {
  const filters = filtersIn(facets);
  const pick = (isUk: (name: string) => boolean) => {
    for (const f of filters) {
      const ids = list(f.values).map(object).filter((v) => text(v.id) && isUk(text(v.descriptor))).map((v) => text(v.id));
      if (ids.length) return { [text(f.facetParameter)]: ids.slice(0, 40) };
    }
    return null;
  };
  return pick((name) => UK.test(name)) ?? pick((name) => countryOf(name) === "uk");
}
function workday(company: string, host: string, site: string, terms: string[], today: string): Listing {
  const url = `https://${host}/wday/cxs/${host.split(".")[0].replaceAll("-", "_")}/${site}/jobs`;
  const ask = (searchText: string, appliedFacets: Record<string, string[]> = {}): Ask => ({ url, body: { limit: 20, offset: 0, searchText, appliedFacets } });
  return {
    asks: [ask(terms[0])],
    read: (b, asked) => {
      const { jobPostings, facets, total } = object(b);
      if (!Array.isArray(jobPostings)) return null;
      const { appliedFacets, searchText } = object(asked.body);
      const narrowed = Object.keys(object(appliedFacets)).length > 0;
      const uk = narrowed ? null : ukFilter(facets);
      const others = terms.filter((t) => t !== searchText);
      // A site that lists its countries can be asked for the UK, so a town we don't know in the answer for everywhere is abroad.
      const listsCountries = !narrowed && filtersIn(facets).some((f) => /country/i.test(text(f.facetParameter)));
      return {
        jobs: jobs(company, jobPostings.map(object).map((j) => {
          const path = text(j.externalPath);
          const said = text(j.locationsText);
          // With several places it only says how many, but the first is in the address.
          const place = !said || /^\d+ locations?$/i.test(said) ? decodeURIComponent(/^\/job\/([^/]+)\//.exec(path)?.[1] ?? "").replace(/-+/g, " ") : said;
          return path.startsWith("/job/") && !(listsCountries && countryOf(place) === "unknown") ? { title: j.title, places: [narrowed ? inUk(place) : place], url: `https://${host}/${site}${path}`, posted: postedOn(text(j.postedOn), today) } : null;
        })),
        more: narrowed ? [] : [...(uk && (listsCountries || Number(total) > 20) ? [ask(text(searchText), uk)] : []), ...(searchText === terms[0] ? others.map((t) => ask(t, uk ?? {})) : [])],
      };
    },
  };
}

function oracle(company: string, host: string, site: string, terms: string[]): Listing {
  const ask = (term: string, place = ""): Ask => ({
    url: `https://${host}/hcmRestApi/resources/latest/recruitingCEJobRequisitions?onlyData=true&expand=requisitionList.secondaryLocations&finder=findReqs;siteNumber=${site},facetsList=LOCATIONS,limit=50,keyword=${encodeURIComponent(term)}${place && `,selectedLocationsFacet=${place}`}`,
  });
  return {
    asks: [ask(terms[0])],
    read: (b, asked) => {
      const page = object(list(object(b).items)[0]);
      if (!Array.isArray(page.requisitionList)) return null;
      const first = asked.url === ask(terms[0]).url;
      const uk = text(list(page.locationsFacet).map(object).find((l) => UK.test(text(l.Name)))?.Id);
      return {
        jobs: jobs(company, page.requisitionList.map(object).map((j) => ({
          title: j.Title, places: [text(j.PrimaryLocation), ...list(j.secondaryLocations).map((l) => text(object(l).Name))], url: `https://${host}/hcmUI/CandidateExperience/en/sites/${site}/job/${text(j.Id)}`, posted: day(j.PostedDate),
        }))),
        more: first ? [...(uk && Number(page.TotalJobsCount) > 50 ? [ask(terms[0], uk)] : []), ...terms.slice(1).map((t) => ask(t, uk))] : [],
      };
    },
  };
}

/** Phenom runs careers sites on the company's own address, so its links are marked "phenom:". */
function phenom(company: string, link: URL, terms: string[]): Listing {
  const [country = "global", lang = "en"] = link.pathname.split("/").filter(Boolean);
  const ask = (keywords: string): Ask => ({
    url: `${link.origin}/widgets`,
    body: {
      lang: `${lang}_${country}`, deviceType: "desktop", country, pageName: "search-results", ddoKey: "refineSearch", sortBy: "", subsearch: "", from: 0, jobs: true, counts: true, all_fields: ["category", "country", "city"], size: 100,
      clearAll: false, jdsource: "facets", isSliderEnable: false, pageId: "page10", siteType: "external", keywords, global: country === "global", selected_fields: country === "global" ? { country: ["United Kingdom"] } : {}, locationData: {},
    },
  });
  return {
    asks: terms.map(ask),
    read: (b) => {
      const found = object(object(object(b).refineSearch).data).jobs;
      return !Array.isArray(found) ? null : {
        jobs: jobs(company, found.map(object).map((j) => ({ title: j.title, places: [text(j.location) || join(j.city, j.country)], url: `${link.origin}/${country}/${lang}/job/${encodeURIComponent(text(j.jobId))}`, posted: day(j.postedDate) }))),
      };
    },
  };
}

const amazon = (company: string, terms: string[]): Listing => ({
  asks: terms.map((t) => ({ url: `https://www.amazon.jobs/en/search.json?base_query=${encodeURIComponent(t)}&normalized_country_code%5B%5D=GBR&result_limit=100&offset=0&sort=recent` })),
  read: (b) => (!Array.isArray(object(b).jobs) ? null : {
    jobs: jobs(company, list(object(b).jobs).map(object).map((j) => {
      const posted = Date.parse(`${text(j.posted_date)} UTC`);
      return { title: j.title, places: [text(j.normalized_location) || text(j.location)], url: `https://www.amazon.jobs${text(j.job_path)}`, posted: Number.isNaN(posted) ? "" : day(posted) };
    })),
  }),
});

const GOLDMAN_QUERY = "query GetRoles($searchQueryInput: RoleSearchQueryInput!) { roleSearch(searchQueryInput: $searchQueryInput) { totalCount items { roleId jobTitle locations { primary city state country } externalSource { sourceId } } } }";
function goldman(company: string): Listing {
  const SIZE = 100;
  const page = (pageNumber: number): Ask => ({
    url: "https://api-higher.gs.com/gateway/api/v1/graphql",
    body: { operationName: "GetRoles", query: GOLDMAN_QUERY, variables: { searchQueryInput: { page: { pageSize: SIZE, pageNumber }, sort: { sortStrategy: "RELEVANCE", sortOrder: "DESC" }, filters: [], experiences: ["EARLY_CAREER", "CAMPUS"], searchTerm: "" } } },
  });
  return {
    asks: [page(0)],
    read: (b, ask) => {
      const { items, totalCount } = object(object(object(b).data).roleSearch);
      if (!Array.isArray(items)) return null;
      const next = page((JSON.parse(JSON.stringify(ask.body)).variables.searchQueryInput.page.pageNumber as number) + 1);
      return {
        jobs: jobs(company, items.map(object).map((j) => ({ title: j.jobTitle, places: list(j.locations).map(object).map((l) => join(l.city, l.country)), url: `https://higher.gs.com/roles/${encodeURIComponent(text(object(j.externalSource).sourceId))}` }))),
        more: items.length === SIZE && Number(totalCount) > SIZE ? [next] : [],
      };
    },
  };
}

const ibm = (company: string): Listing => ({
  asks: [{
    url: "https://www-api.ibm.com/search/api/v2",
    body: {
      appId: "careers", scopes: ["careers2"], query: { bool: { must: [] } }, size: 30, from: 0, sort: [{ _score: "desc" }, { pageviews: "desc" }], lang: "zz", localeSelector: {}, sm: { query: "", lang: "zz" },
      post_filter: { bool: { must: [{ term: { field_keyword_05: "United Kingdom" } }, { bool: { should: ["Entry Level", "Internship"].map((level) => ({ term: { field_keyword_18: level } })) } }] } },
      _source: ["_id", "title", "url", "dcdate", "field_keyword_05", "field_keyword_18", "field_keyword_19"],
    },
  }],
  read: (b) => {
    const { hits } = object(object(b).hits);
    return !Array.isArray(hits) ? null : { jobs: jobs(company, hits.map((h) => object(object(h)._source)).map((j) => ({ title: j.title, places: [join(j.field_keyword_19, j.field_keyword_05)], url: text(j.url), type: j.field_keyword_18, posted: day(j.dcdate) }))) };
  },
});

function eightfold(company: string, link: URL, terms: string[]): Listing {
  const SIZE = 10;
  const ask = (term: string, start = 0): Ask => ({ url: `${link.origin}/api/pcsx/search?domain=${encodeURIComponent(link.searchParams.get("domain") ?? "")}&query=${encodeURIComponent(term)}&location=United%20Kingdom&start=${start}` });
  return {
    asks: terms.map((t) => ask(t)),
    read: (b, asked) => {
      const { positions, count } = object(object(b).data);
      if (!Array.isArray(positions)) return null;
      const sent = new URL(asked.url).searchParams;
      const next = Number(sent.get("start")) + SIZE;
      return {
        jobs: jobs(company, positions.map(object).map((j) => ({ title: j.name, places: list(j.locations).map(text), url: `${link.origin}/careers/job/${text(j.id)}`, posted: typeof j.postedTs === "number" ? day(j.postedTs * 1000) : "" }))),
        more: positions.length === SIZE && Number(count) > next ? [ask(sent.get("query") ?? "", next)] : [],
      };
    },
  };
}

const JOB_LINK = /\/(JobDetail|FolderDetail|Vacancies|jobs?|opp|results)\/[^?#]*\d{3}/i;
const BUTTON = /^(view|apply|save|learn|read|see|find out)\b/i;
const NEXT_PAGE = /[?&;](jobOffset|folderOffset|startrow)=(\d+)/;
/** How far after a title its place can be, so a long page is never searched to its end for each job. */
const NEARBY = 6_000;
const LONGEST_PAGE = 4_000_000;
const MOST_ON_A_PAGE = 300;

const attribute = (tag: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`, "i").exec(tag)?.[1].replaceAll("&amp;", "&") ?? "";

const linesOf = (html: string) => html.replace(/<\/?(b|strong|i|em)\b[^<>]*>/gi, "").split(/<[^<>]*>/).map(text).filter(Boolean);
/** What kind of programme a job says it is, such as "Programme: Full Time Graduate". */
function typeBeside(html: string): string {
  const lines = linesOf(html);
  const at = lines.findIndex((l) => /^program(me)?( type)?\s*(:|$)/i.test(l));
  return at < 0 ? "" : lines[at].replace(/^[^:]*:?\s*/, "") || (lines[at + 1] ?? "");
}
/** The place written beside a job: in something named "location", after the word "Location", or else straight after the title. */
function placeBeside(html: string): string {
  const named = [...html.matchAll(/<([^<>]*)>([^<>]*)/g)].find(([, tag, said]) => /location/i.test(attribute(tag, "class") + attribute(tag, "id")) && !/label/i.test(attribute(tag, "class")) && text(said) && !/^location:?$/i.test(text(said)));
  const lines = linesOf(html);
  const labelled = lines.find((l) => /^location:\s*\S/i.test(l));
  const after = lines.slice(1).find((l) => countryOf(l) !== "unknown");
  return (labelled?.replace(/^location:\s*/i, "") ?? text(named?.[2])).slice(0, LONGEST_PLACE).replace(/[\s,-]+$/, "") || after || "";
}

/** A web page of jobs, marked "page:". A job is any link that looks like one, named by its own words or by the heading above it. */
const webPage = (company: string, link: string): Listing => ({
  asks: [{ url: link }],
  read: (b, asked) => {
    if (typeof b !== "string" || asked.url.length >= LONGEST_ADDRESS) return null;
    const html = b.slice(0, LONGEST_PAGE).replace(/<!--|-->/g, " ").replace(/&#0?39;/g, "’").replace(/&nbsp;/g, " ");
    const resolve = (href: string, from: URL | string) => {
      const url = href.length < LONGEST_ADDRESS ? URL.parse(href, from)?.href ?? "" : "";
      return url.length < LONGEST_ADDRESS ? url : "";
    };
    const base = resolve(attribute(/<base\b[^<>]*>/i.exec(html)?.[0] ?? "", "href"), asked.url) || asked.url;
    const found: { title: string; url: string; at: number }[] = [];
    const seen = new Set<string>();
    const wordsIn = (m: RegExpExecArray) => {
      const inside = html.slice(m.index + m[0].length, m.index + m[0].length + NEARBY);
      return text(inside.slice(0, Math.max(0, inside.indexOf(`</${m[1]}>`))));
    };
    let heading: RegExpExecArray | null = null;
    for (const m of html.matchAll(/<(a|h[1-6])(\s[^<>]*)?>/gi)) {
      if (m[1].toLowerCase() !== "a") {
        heading = m;
        continue;
      }
      const url = resolve(attribute(m[0], "href"), base);
      if (seen.has(url) || !JOB_LINK.test(url)) continue;
      seen.add(url);
      // A button such as "Learn more" can say what about, for people using a screen reader.
      const about = /^(?:learn|read|find out) more about (.+)$/i.exec(text(attribute(m[0], "aria-label")).slice(0, LONGEST_TITLE))?.[1];
      const said = about ?? wordsIn(m);
      if (said && !BUTTON.test(said)) found.push({ title: said, url, at: m.index });
      else if (heading) found.push({ title: wordsIn(heading), url, at: heading.index });
      if (found.length === MOST_ON_A_PAGE) break;
    }
    const nextAt = (link: string) => Number(NEXT_PAGE.exec(link)?.[2] ?? 0);
    const next = [...html.matchAll(/\shref="([^"]*)"/g)].filter((m) => m[1].length < LONGEST_ADDRESS && NEXT_PAGE.test(m[1])).map((m) => resolve(m[1].replaceAll("&amp;", "&"), asked.url))
      .filter((l) => nextAt(l) > nextAt(asked.url) && new URL(l).origin === new URL(asked.url).origin).sort((x, y) => nextAt(x) - nextAt(y))[0];
    return {
      jobs: jobs(company, found.map((f, i) => {
        const beside = html.slice(f.at, Math.min(f.at + NEARBY, found[i + 1]?.at ?? Infinity));
        return { title: f.title, places: [placeBeside(beside)], url: f.url, type: typeBeside(beside) };
      })),
      more: next && found.length ? [{ url: next }] : [],
    };
  },
});

const NAME = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/;

/** How to read a company's careers link, or null when it isn't on a system we know. */
export function listingOf(company: string, link: string, terms: string[], today: string): Listing | null {
  const [, mark, address] = /^(phenom:|page:)?(.*)$/.exec(link)!;
  const url = URL.parse(address);
  if (url?.protocol !== "https:") return null;
  if (mark === "phenom:") return phenom(company, url, terms);
  if (mark === "page:") return webPage(company, url.href);
  if (url.pathname === "/careers" && url.searchParams.has("domain")) return eightfold(company, url, terms);
  const host = url.hostname;
  if (host === "www.amazon.jobs") return amazon(company, terms);
  if (host === "higher.gs.com") return goldman(company);
  if (host === "www.ibm.com") return ibm(company);
  const parts = url.pathname.split("/").filter(Boolean);
  if (/\.oraclecloud\.com$/.test(host)) {
    const site = parts[parts.indexOf("sites") + 1] ?? "";
    return parts.includes("sites") && NAME.test(site) ? oracle(company, host, site, terms) : null;
  }
  const board = (/^[a-z]{2}-[A-Z]{2}$/.test(parts[0] ?? "") ? parts[1] : parts[0]) ?? "";
  if (!NAME.test(board)) return null;
  if (/^(job-)?boards(\.eu)?\.greenhouse\.io$/.test(host)) return greenhouse(company, board);
  if (/^jobs\.(eu\.)?lever\.co$/.test(host)) return lever(company, host.slice(5), board);
  if (host === "jobs.ashbyhq.com") return ashby(company, board);
  if (/^(jobs|careers)\.smartrecruiters\.com$/.test(host)) return smartRecruiters(company, board);
  if (host === "apply.workable.com") return workable(company, board);
  if (/^[\w-]+\.wd[\w-]*\.myworkdayjobs\.com$/.test(host)) return workday(company, host, board, terms, today);
  return null;
}

export type Reader = { ask: (ask: Ask) => Promise<{ status: number; body: unknown }>; wait: () => Promise<void> };
const SITES_AT_ONCE = 6;

/**
 * Reads every company's list, a few careers systems at once but one request at a time to each.
 * Systems in `busy` are skipped, and ones that say they've had too many requests are added to it.
 */
export async function readListings(companies: { name: string; boards?: string[] }[], terms: string[], today: string, { ask, wait }: Reader, busy: Set<string>, onProgress: (done: number, total: number) => void = () => {}) {
  const found: Listed[] = [];
  const failed = new Map<string, string>();
  const boards = companies.flatMap((c) => (c.boards ?? []).map((link) => ({ name: c.name, listing: listingOf(c.name, link, terms, today) })));
  const known = boards.flatMap((b) => (b.listing ? [{ ...b, listing: b.listing }] : []));
  for (const b of boards) if (!b.listing) failed.set(b.name, "The careers link isn’t one Jobtrack can read.");
  // The site shared by most companies takes longest, so it starts first.
  const sites = [...Map.groupBy(known, (b) => siteOf(b.listing.asks[0].url))].sort((a, b) => b[1].length - a[1].length);
  let done = 0;
  const readSite = async ([site, list]: (typeof sites)[number]) => {
    let first = true;
    for (const { name, listing } of list) {
      const asks = [...listing.asks];
      for (let sent = 0; asks.length && sent < MOST_ASKS; sent++) {
        if (busy.has(site)) {
          failed.set(name, "The careers site has had too many requests today.");
          break;
        }
        if (!first) await wait();
        first = false;
        const next = asks.shift()!;
        let problem = "";
        try {
          const { status, body } = await ask(next);
          const answer = status === 200 ? listing.read(body, next) : null;
          if (answer) {
            found.push(...answer.jobs);
            asks.push(...(answer.more ?? []));
          } else if (status === 429) busy.add(site);
          else problem = status === 401 || status === 403 ? "The careers site won’t let Jobtrack read it." : "The careers site didn’t answer properly.";
        } catch (e) {
          console.error(name, e);
          problem = "The careers site couldn’t be reached.";
        }
        if (busy.has(site)) problem = "The careers site has had too many requests today.";
        if (problem) {
          failed.set(name, problem);
          break;
        }
      }
      onProgress(++done, known.length);
    }
  };
  await Promise.all(Array.from({ length: SITES_AT_ONCE }, async () => {
    for (let site = sites.shift(); site; site = sites.shift()) await readSite(site);
  }));
  return { jobs: found, failed };
}
