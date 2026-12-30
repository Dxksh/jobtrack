import { daysBetween } from "./dates.ts";

/** Reads what a posting says about nationality, visas, dates and pay. Every answer comes with the posting's own words. */

/** "needs" is a clear condition. "unclear" is a mention he should read for himself. */
export type Mention = { level: "needs" | "unclear"; quote: string };

const LONGEST_JOINED_LIST = 400;
const LIST_INTRO = /\b(must (be|hold|have)|one of|either|any of|the following)\b[^.]{0,30}:$/i;
const BULLET = /^\s*[-•*–]\s*/;

/** Each sentence, heading or bullet. A short list after "you must be one of:" is kept together, as its lines are alternatives. */
export function sentences(text: string): string[] {
  const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const joined: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const items: string[] = [];
    let whole = lines[i];
    // Stops once the list is too long to join, or a page full of these would take hours.
    if (LIST_INTRO.test(lines[i])) while (whole.length <= LONGEST_JOINED_LIST && BULLET.test(lines[i + 1 + items.length] ?? "")) {
      items.push(lines[i + 1 + items.length].replace(BULLET, ""));
      whole += `${items.length > 1 ? ";" : ""} ${items.at(-1)}`;
    }
    if (items.length && whole.length <= LONGEST_JOINED_LIST) {
      joined.push(whole);
      i += items.length;
    } else joined.push(lines[i]);
  }
  return joined
    .flatMap((l) => l.replace(BULLET, "").split(/(?<!\b(?:e\.g|i\.e|etc|incl|approx|U\.K)\.)(?<=[.!?])\s+(?=["“(]?[A-Z0-9])/))
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

const plain = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/u\.k\.?/g, "uk").replace(/u\.a\.e\.?/g, "uae");

/** "not", "don't" or "no" just before a condition, as in "you do not need to be". */
const NOT_BEFORE = /(?:\bnot|n't|\bno|\bnever)\s+(?:[\w']+\s+){0,2}$/;
const NOT_A_RULE = /\bregardless\b|\bwhether or not\b|\birrespective\b/;
const NOT_CLEAR = /\b(some|certain|might|could|particular|selected|prefer\w*|ideal\w*|desirable|advantage\w*|priority|such as|e\.g\.|for example)\b/;
/** Case matters: "may" is a doubt, "May" is a month. */
const MAY = /\bmay\b/;
const CAN_WORK = "(?:right to work|eligible to work|permission to work|visas?|work permit)";
/** "British citizen or have a visa", either way round. */
const OR_CAN_WORK = new RegExp(`(?:\\bor\\b|;)(?! transfer).*\\b${CAN_WORK}\\b|\\b${CAN_WORK}\\b.*\\bor\\b`);
const PERMANENT = new RegExp([
  "\\b(?:permanent|indefinite|unlimited)(?:,|\\s|\\band\\b|\\bfull\\b|\\bunrestricted\\b|\\bunlimited\\b|\\buk\\b|\\blegal\\b|\\bexisting\\b)*\\b(?:rights?|permission|leave|authori[sz]ation|eligibility) (?:to|in)\\b(?: (?:live and )?(?:work|remain))?",
  "\\bindefinite leave\\b(?: to remain)?", "\\bilr\\b", "\\bsettled status\\b", "\\bpermanent residen(?:t|cy|ce)\\b",
  "\\bright to (?:live and )?work (?:[\\w']+ ){0,5}(?:permanently|indefinitely|on a permanent basis)",
].join("|"));

export const NATIONS = {
  British: "(?:british|uk|united kingdom)",
  UAE: "(?:uae|emirati|united arab emirates)",
} as const;
export type Nation = keyof typeof NATIONS;

const UP_TO = (n: number) => `(?:[\\w'/,-]+ ){0,${n}}?`;
function nationRules(nation: Nation) {
  const other = "(?:(?: ?/ ?| or | and |, )(?:an? )?(?:eu|eea|european|irish|swiss|commonwealth|gcc|saudi|us|australian|canadian|new zealand)\\b)*";
  const noun = "(?:nationals?\\b(?! (?:insurance|security|living|grid|health|average|curriculum|and international|or international|bank))|citizens?\\b|citizenship|nationality|passport)";
  const who = `\\b${NATIONS[nation]}${other} ${noun}${nation === "UAE" ? "|\\bemiratis?\\b|\\bemirati[sz]ation\\b|\\buaen\\b|إماراتي" : ""}`;
  const person = `(?:${who})`;
  return {
    wider: new RegExp(`\\b${NATIONS[nation]}(?: ?/ ?| or | and |, )(?:an? )?(?:eu|eea|european|irish|swiss|commonwealth|gcc|saudi|us|australian|canadian|new zealand)\\b`),
    mention: new RegExp(`${person}|\\bnationality\\b[^.]{0,20}: ?(?:sole )?${NATIONS[nation]}\\b`),
    hint: new RegExp(`\\b(?:should be|prefer\\w*|priority|nationality[^.]{0,20}:|eligibility:)`),
    needs: [
      `\\b(?:must|need to|needs to|required to|have to|has to) (?:also |all )?(?:be|hold|have|possess) ${UP_TO(5)}${person}`,
      `\\brequires? ${UP_TO(5)}${person}`,
      `\\b(?:only|exclusively|solely|restricted to|limited to) ${UP_TO(6)}${person}`,
      `${person} (?:and (?:those|people|anyone|holders) [^.]{0,40})?only\\b`,
      `${person} ${UP_TO(2)}(?:is|are) (?:(?!not\\b)[\\w']+ ){0,2}(?:required|essential|mandatory|needed|necessary|requirement)\\b`,
      `\\b(?:programme|program|role|position|opportunity|vacancy|scheme|internship|traineeship) ${UP_TO(5)}(?:for|to|at) ${UP_TO(2)}${person}`,
    ].map((r) => new RegExp(r)),
  };
}
const NATION_RULES = { British: nationRules("British"), UAE: nationRules("UAE") };

const clearest = (found: (Mention | null)[]) => found.find((f) => f?.level === "needs") ?? found.find((f) => f) ?? null;
const doubtful = (s: string) => NOT_CLEAR.test(plain(s)) || MAY.test(s);

/** Whether only one country's nationals can have the job. */
export function nationality(title: string, text: string, nation: Nation): Mention | null {
  const rules = NATION_RULES[nation];
  const inTitle = rules.mention.exec(plain(title));
  if (inTitle && !/\bnon[- ]|\ball nationalities\b|\bresidents?\b/.test(plain(title))) return { level: rules.wider.test(plain(title)) || doubtful(title) ? "unclear" : "needs", quote: title };
  return clearest(sentences(text).map((quote) => {
    const s = plain(quote);
    if (!rules.mention.test(s) || NOT_A_RULE.test(s)) return null;
    for (const rule of rules.needs) {
      const m = rule.exec(s);
      if (!m || /\bnot\b|n't/.test(m[0]) || NOT_BEFORE.test(s.slice(0, m.index))) continue;
      if (OR_CAN_WORK.test(s.slice(m.index).replace(new RegExp(PERMANENT, "g"), ""))) return null;
      return { level: doubtful(quote) || rules.wider.test(s) ? "unclear" : "needs", quote };
    }
    return rules.hint.test(s) ? { level: "unclear", quote } : null;
  }));
}

/** Whether a visa that runs out isn't enough. */
export function permanentRight(text: string): Mention | null {
  return clearest(sentences(text).map((quote) => {
    const s = plain(quote);
    const m = PERMANENT.exec(s);
    if (!m) return /\bunrestricted (?:[\w']+ ){0,2}right to (?:live and )?work\b/.test(s) && !NOT_A_RULE.test(s) ? { level: "unclear", quote } : null;
    if (NOT_A_RULE.test(s) || OR_CAN_WORK.test(s.replace(new RegExp(PERMANENT, "g"), ""))) return null;
    const refused = /\b(?:cannot|can't|unable|not be|won't)\b.*\b(?:consider|accept|progress|proceed)/.test(s);
    if (!refused && /(?:\bnot|n't|\bno|\bwithout)\s+(?:[\w']+\s+){0,5}$/.test(s.slice(0, m.index))) return null;
    const asked = refused || m.index === 0 || /\b(must|need|needs|requires?|required|only|essential|mandatory|demonstrate|evidence|proof|have to|should|applicants|candidates)\b/.test(s);
    return { level: asked && !doubtful(quote) ? "needs" : "unclear", quote };
  }));
}

const OTHER_SPONSORS = /\b(?:sports?|event|brand|exam|study|studies|executive|project|programme|qualification|clinical|music|festival|commercial|corporate) sponsor\w*/g;
const REFUSALS = [
  /(?<!\bif you )(?:\b(?:cannot|can not|unable|not)|n't)\s+(?:[\w'/-]+\s+){0,7}?(?:sponsor(?:ship|ing)?\b|sponsored visas?)/g,
  /(?:\bcannot|\bcan not|\bunable to|\bnot|n't)\s+(?:be able to )?(?:offer|provide|support|obtain|arrange)\s+(?:[\w'/-]+\s+){0,3}?visas?\b/g,
  /\b(?:no|without|nor|neither)\s+(?:(?:the|any|a|an|need|needing|require|requirement|requiring|for|of|to|visas?|work|employer|company|immigration|future|current|further|offer|offering|provide|or|uk|skilled|worker)\s+){0,8}sponsorship/g,
  /\bsponsorship(?:\s+(?!available|offered|provided|possible|who|which|if|and)[\w'/-]+){0,6}?\s+(?:not\b|cannot\b|unavailable\b|(?:is|are|ca|wo)n't)/g,
  /\bsponsorship\b[^.]{0,20}[:–-]\s*no\b/g,
  /\bsponsor\w*\b.*\b(?:cannot|unable|not|won't|can't)\s+(?:[\w']+\s+){0,4}?(?:progress|proceed|consider|accept|take)\b/g,
];
const OFFERS = [
  /\b(?:offer|provide|support|consider|arrange|cover)(?:s|ing|ed)?\s+(?:[\w'/-]+\s+){0,5}?(?:sponsorship|(?:skilled worker|work|working|tier 2|employment) visas?)\b/,
  /\bsponsor(?:s|ing)?\s+(?:[\w'/-]+\s+){0,4}?(?:visas?|skilled workers?)\b/,
  /\bsponsorship(?:\s+(?!if|who|not)[\w'/-]+){0,6}?\s+(?:available|offered|provided|possible|supported)\b/,
  /\bsponsorship\b[^.]{0,20}[:–-]\s*yes\b/,
];
/** What every sponsored visa depends on, so saying it isn't a doubt. */
const ALWAYS = /\b(?:if|where|provided|providing|subject to)\b[^.;]{0,80}?\b(?:home office|eligibility|immigration)\b(?:['’]s)?|\bif your (?:current )?right to work is (?:temporary|limited|time[- ]limited)\b/g;
const MAYBE = /\b(might|if|considered|consider|case[- ]by[- ]case|exceptional|some|certain|depending|where)\b/;

export type Sponsorship = { says: "offers" | "refuses" | "unclear" | "silent"; quote: string };

/** What the posting says about sponsoring a visa. When it says both yes and no, that is "unclear". */
export function sponsorship(text: string): Sponsorship {
  const quotes: Partial<Record<Sponsorship["says"], string>> = {};
  for (const quote of sentences(text)) {
    let s = plain(quote).replace(OTHER_SPONSORS, " ");
    if (!/\bsponsor|\bvisas?\b/.test(s)) continue;
    const about = /\bsponsorship\b|\blicen[cs]ed sponsor\b|\bsponsor(?:ship)? licen[cs]e\b|\bsponsor\w*\b.*\bvisas?\b|\bvisas?\b.*\bsponsor/.test(s);
    const before = s;
    for (const r of REFUSALS) s = s.replace(r, " ");
    if (s !== before) quotes.refuses ??= quote;
    if (OFFERS.some((r) => r.test(s))) quotes[MAYBE.test(s.replace(ALWAYS, " ")) || MAY.test(quote) ? "unclear" : "offers"] ??= quote;
    else if (s === before && about) quotes.unclear ??= quote;
  }
  if (quotes.refuses && quotes.offers) return { says: "unclear", quote: quotes.refuses };
  for (const says of ["refuses", "offers", "unclear"] as const) if (quotes[says]) return { says, quote: quotes[says] };
  return { says: "silent", quote: "" };
}

const SHORTEST_CLEAR_SENTENCE = 6;
/** The first full sentence that fits, or a heading when that is all there is. */
function firstQuote(text: string, fits: (plain: string) => boolean): string | null {
  const found = sentences(text).filter((s) => fits(plain(s)));
  return found.find((s) => s.split(" ").length >= SHORTEST_CLEAR_SENTENCE) ?? found[0] ?? null;
}

const CLEARANCE = new RegExp([
  "\\bsecurity (?:clear\\w+|vetting)", "\\bvetting clearance", "\\bdeveloped vetting", "\\b(?:sc|dv|ctc|nato)[ -](?:clear\\w+|vett\\w+|level|eligib\\w+)",
  "\\b(?:resid\\w+|lived|living) (?:[\\w']+ ){0,6}uk (?:[\\w']+ ){0,6}years?\\b",
].join("|"));

export const clearance = (text: string) => firstQuote(text, (s) => {
  const m = CLEARANCE.exec(s);
  return !!m && !NOT_BEFORE.test(s.slice(0, m.index)) && !/\bnot (?:be )?(?:required|needed|necessary)\b|n't (?:required|needed)/.test(s);
});

const GRADUATE_VISA = /\bgraduate (?:route )?visa|\bgraduate route\b|\bpost[- ]study\b|\btime[- ]limited (?:visa|right)|\bgraduate(?:,| or| and) (?:[\w-]+,? ){0,4}visas?\b/;
/** Any mention of the visa he has, good or bad. */
export const graduateVisa = (text: string) => firstQuote(text, (s) => GRADUATE_VISA.test(s));

const TURNS_AWAY = /\b(?:cannot|can not|can't|do not|don't|unable to|not able to|will not|won't) (?:currently |be able to )?(?:accept|consider|progress|process|take)\b/;
/** A sentence that turns away people on the visa he has. One about sponsoring them, or with an exception, is only a mention. */
export const refusesGraduateVisa = (text: string) => firstQuote(text, (s) => {
  const [refusal, visa] = [TURNS_AWAY.exec(s), GRADUATE_VISA.exec(s)];
  return !!refusal && !!visa && refusal.index < visa.index && !/\b(?:sponsor\w*|but|however|only)\b/.test(s.slice(refusal.index, visa.index)) && !/\b(?:unless|except|without)\b/.test(s);
});

const MONTHS = "january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec";
/** Words that can sit between "graduating" and the year it is about, so "Graduate Programme 2027" isn't read as a graduation year. */
const GRADUATING = new RegExp(`\\bgraduat(?:e|ed|ing|ion)\\s+(?:(?:in|between|from|during|is|of|the|date|year|a|university|with|on|or|and|your|degree|early|late|end|spring|summer|autumn|winter|either|${MONTHS})\\s+)*20\\d\\d`);
const YEAR_GROUP = /\b20\d\d graduates\b/;
const OPEN_ENDED = /\b(within|last|past|since|before|by|no later|recent|previous|already|up to|any year|or (?:earlier|before|later|after|above))\b/;

function yearsIn(s: string): number[] {
  const years = [...s.matchAll(/\b20\d\d\b/g)].map((m) => ({ at: m.index, year: Number(m[0]) }));
  return years.flatMap(({ at, year }, i) => {
    const next = years[i + 1];
    const between = next && s.slice(at + 4, next.at);
    const range = between !== undefined && (/^\s*(?:-|–|to)\s*/.test(between) || (/\bbetween\b/.test(s.slice(0, at)) && /\band\b/.test(between)));
    return range ? Array.from({ length: Math.max(1, next.year - year + 1) }, (_, n) => year + n) : [year];
  });
}

/** The sentence that rules out people who finished university in the given year, if there is one. */
export function graduation(text: string, year: number): string | null {
  if (!year) return null;
  let wrong: string | null = null;
  for (const quote of sentences(text)) {
    const s = plain(quote);
    if (GRADUATING.test(s) || YEAR_GROUP.test(s)) {
      if (OPEN_ENDED.test(s) || yearsIn(s).includes(year)) return null;
      wrong ??= quote;
    } else if (/\bpenultimate\b|\b(?:currently|must be) (?:[\w']+ ){0,3}(?:enrolled|studying)\b|\breturning to (?:your )?(?:university|studies|full-time education)\b/.test(s)
      && !/\bgraduat(?:es?|ed)\b(?! (?:programme|program|scheme|role))|\bcompleted\b|\brecent\b|\bif you\b/.test(s)) wrong ??= quote;
  }
  return wrong;
}

/** `low` and `high` are yearly pounds, or null when the posting gives pay some other way. */
export type Pay = { said: string; low: number | null; high: number | null };
const LEAST_YEARLY = 12_000;
const MOST_YEARLY = 250_000;
const AMOUNT = "(\\d[\\d,]*(?:\\.\\d+)?)\\s?(k|m|bn|million|billion)?\\b";
const MONEY = new RegExp(`(£|€|\\$|\\bgbp|\\baed|\\beur|\\busd)\\s?${AMOUNT}(?:\\s?(?:-|–|—|to|and)\\s?(?:£|gbp)?\\s?${AMOUNT})?`, "gi");
const ABOUT_PAY = /\b(salary|pay|paid|pays|remuneration|compensation|per annum|p\.a|pa|per year|a year|annual|annually|package|starting|base|hourly|stipend)\b/;
const NOT_PAY = /\b(bonus|one-off|budget|revenue|turnover|funding|savings?|insurance|cover|allowance|loan|expenses|funds?)\b/;
const NOT_YEARLY = /^[^.,;]{0,12}?\b(?:per|an?|\/)\s?(hour|day|week|month)\b|^\s?(?:hourly|daily|weekly|monthly|p\/h|pd|pw|pcm)\b/;

export function payOf(text: string): Pay | null {
  let yearly: { said: string; low: number; high: number } | null = null;
  let other: Pay | null = null;
  for (const quote of sentences(text)) {
    if (!ABOUT_PAY.test(plain(quote))) continue;
    for (const m of quote.matchAll(MONEY)) {
      const [whole, currency, a, aUnit, b, bUnit] = m;
      const value = (n: string, unit = "") => Number(n.replaceAll(",", "")) * (/^k$/i.test(unit) ? 1000 : /^(m|million)$/i.test(unit) ? 1e6 : /^(bn|billion)$/i.test(unit) ? 1e9 : 1);
      const after = quote.slice(m.index + whole.length);
      if (NOT_PAY.test(plain(after).match(/^\W*(?:[\w-]+\W+){0,2}[\w-]*/)?.[0] ?? "") || /\b(bonus|budget|allowance)\W+(?:\w+\W+){0,2}$/i.test(quote.slice(0, m.index))) continue;
      const period = NOT_YEARLY.exec(plain(after));
      const low = value(a, aUnit ?? bUnit);
      const high = b ? value(b, bUnit) : low;
      if (period || !/£|gbp/i.test(currency)) other ??= { said: `${whole}${period?.[0] ?? ""}`.trim(), low: null, high: null };
      else if (low >= LEAST_YEARLY && high <= MOST_YEARLY && high >= low)
        yearly = yearly ? { said: yearly.said, low: Math.min(yearly.low, low), high: Math.max(yearly.high, high) } : { said: whole.trim(), low, high };
    }
  }
  return yearly ?? other;
}

const MONTH_NAMES = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const ON_DAY = `(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (${MONTHS})\\b,?(?: (20\\d\\d))?`;
const MONTH_FIRST = `(${MONTHS}) (\\d{1,2})(?:st|nd|rd|th)?\\b,?(?: (20\\d\\d))?`;
const DATE = new RegExp(`\\b(?:(20\\d\\d)-(\\d\\d)-(\\d\\d)|(\\d{1,2})/(\\d{1,2})/(20\\d\\d)|${ON_DAY}|${MONTH_FIRST})`);
/** A closing date has to come soon after the words, so a start date later in the sentence isn't taken for it. */
const CLOSES = /\b(?:clos(?:es?|ing) date|clos(?:es?|ing) on|applications? (?:will )?close|deadline|apply (?:by|before)|applications? (?:must be (?:received|submitted) )?by)\b(?: date)?(?: for (?:applications?|this (?:role|job)))?(?: is)?(?: on)?(?: midnight)?:? ?/;
const LISTED_UNTIL = /\blisted until: /;

/** The day it closes as YYYY-MM-DD, or empty. A date without a year is the next one to come. */
export function closesOn(text: string, today: string): string {
  const read = (s: string): string => {
    const m = DATE.exec(s);
    if (!m || m.index > 0) return "";
    const [, y1, m1, d1, d2, m2, y2, d3, name3, y3, name4, d4, y4] = m;
    const dayOfMonth = Number(d1 ?? d2 ?? d3 ?? d4);
    const name = name3 ?? name4;
    const month = name ? MONTH_NAMES.indexOf(name.slice(0, 3)) + 1 : Number(m1 ?? m2);
    const on = (year: number) => {
      const d = new Date(Date.UTC(year, month - 1, dayOfMonth));
      return d.getUTCMonth() === month - 1 && d.getUTCDate() === dayOfMonth ? d.toISOString().slice(0, 10) : "";
    };
    const year = Number(y1 ?? y2 ?? y3 ?? y4 ?? 0);
    if (year) return on(year);
    const next = on(Number(today.slice(0, 4)));
    return next && daysBetween(next, today) > 0 ? on(Number(today.slice(0, 4)) + 1) : next;
  };
  for (const words of [CLOSES, LISTED_UNTIL])
    for (const quote of sentences(text)) {
      const s = plain(quote);
      const m = words.exec(s);
      const found = m && read(s.slice(m.index + m[0].length).replace(/^(?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?,? /, ""));
      if (found) return found;
    }
  return "";
}

const GONE = /\bno longer (?:accepting applications|available|open|active|advertised|exists?)\b|\b(?:position|role|job|vacancy) (?:has|is) (?:now )?(?:been )?(?:filled|closed|expired|removed)\b|\bapplications? (?:are|have|is) (?:now )?closed\b/;
export const saysClosed = (text: string) => sentences(text).some((s) => GONE.test(plain(s)));
