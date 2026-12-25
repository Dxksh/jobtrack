import { addMonths, day, month } from "./dates.ts";
import type { Sponsor, SponsorMatch } from "./sponsors.ts";
import type { Visa, VisaChoice, VisaSignal } from "./types.ts";

/** With no start date in the posting, a contract is assumed to start within this long. */
export const START_WITHIN_MONTHS = 6;
const SHORTEST_QUOTE = 8;

const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** Whether the posting really contains the words Claude says it does. */
export const appearsIn = (quote: string, posting: string) =>
  flat(quote).length >= SHORTEST_QUOTE && ` ${flat(posting)} `.includes(` ${flat(quote)} `);

export type VisaView = {
  say: string;
  quote?: string;
  detail?: string;
  /** Register names that might be this company. */
  pick?: Sponsor[];
  /** Label for the button that sets this aside. */
  setAside?: string;
  blocker?: boolean;
  next?: "download" | "profile";
};

const ASIDE = "Sponsorship doesn’t matter here";

/** What to say about sponsorship for one job. Claude reads the posting; every decision and date comparison is made here. */
export function visaView(a: {
  signal: VisaSignal; posting: string; visa: Visa; company: string; choice: VisaChoice;
  register: ({ date: string } & SponsorMatch) | null; added: string; today: string;
}): VisaView {
  const { signal: s, visa } = a;
  if (visa.ends < a.today) return { say: `The visa end date on your profile, ${day(visa.ends)}, has passed.`, next: "profile" };
  const name = visa.name || "visa";
  const until = month(visa.ends);
  const quote = appearsIn(s.quote, a.posting) ? s.quote.trim() : "";
  const sponsorship = quote ? s.sponsorship : "silent";

  if (sponsorship === "permanent")
    return { say: `You may not be eligible. They ask for a permanent right to work, and your ${name} ends in ${until}.`, quote, setAside: "Ignore this", blocker: true };

  if (appearsIn(s.termQuote, a.posting) && (s.end || s.months > 0)) {
    const ends = s.end || addMonths(s.start || addMonths(a.added, START_WITHIN_MONTHS), s.months);
    if (ends <= visa.ends)
      return {
        say: "Sponsorship doesn’t matter for this one.",
        quote: s.termQuote.trim(),
        detail: s.end || s.start
          ? `It should end by ${month(ends)}, and your ${name} runs until ${until}.`
          : `They don’t give a start date. If you start by ${month(addMonths(visa.ends, -s.months))}, it ends before your ${name} does in ${until}.`,
      };
  }
  if (sponsorship === "refuses") return { say: `You can work here until ${until}, but they won’t sponsor you after that.`, quote, setAside: ASIDE };
  if (sponsorship === "offers") return { say: "They offer sponsorship.", quote };

  const still = `You can still work here until ${until}.`;
  if (!a.company) return { say: "The posting doesn’t mention sponsorship or name the company.", detail: `${still} Add the company in Details to check it.`, setAside: ASIDE };
  if (!a.register) return { say: "The posting doesn’t mention sponsorship, and the sponsor register hasn’t been downloaded yet.", detail: still, setAside: ASIDE, next: "download" };
  const copy = `Register copy from ${day(a.register.date)}.`;
  const found = a.choice.sponsor ?? a.register.match;
  if (found)
    return {
      say: `${a.company} can sponsor visas, but the posting doesn’t say whether they would for this job.`,
      detail: `Listed by the government as ${[found.name, found.town].filter(Boolean).join(", ")}. ${copy}`,
      setAside: ASIDE,
    };
  const pick = a.choice.noneOfThese ? [] : a.register.close;
  return {
    say: `${a.company} isn’t on the sponsor register under that name.`,
    detail: `${still}${pick.length ? "" : " They may be listed under another name."} ${copy}`,
    ...(pick.length ? { pick } : {}),
    setAside: ASIDE,
  };
}
