/** Works out where a job is from the place a job site gives, such as "London, United Kingdom" or "Remote - UK". */

const flat = (s: string) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const words = (list: string) => list.split("|").map((w) => w.trim()).join("|");
const UK = /\b(uk|gb|gbr|united kingdom|great britain|england|scotland|wales|northern ireland)\b/;
/** Enough to recognise a place given without its country. */
const UK_TOWNS = new RegExp(`\\b(${words(`london|manchester|liverpool|birmingham|leeds|sheffield|bristol|newcastle|nottingham|leicester|edinburgh|glasgow|aberdeen|
  dundee|cardiff|swansea|newport|belfast|cambridge|oxford|reading|slough|bracknell|basingstoke|southampton|portsmouth|brighton|bournemouth|exeter|plymouth|bath|swindon|
  gloucester|cheltenham|worcester|coventry|warwick|leamington spa|derby|stoke-on-trent|stoke|wolverhampton|northampton|milton keynes|luton|bedford|watford|st albans|
  stevenage|hatfield|peterborough|norwich|ipswich|colchester|chelmsford|canterbury|maidstone|crawley|guildford|woking|farnborough|york|hull|bradford|huddersfield|
  wakefield|doncaster|lincoln|durham|sunderland|middlesbrough|darlington|carlisle|lancaster|preston|blackpool|bolton|salford|stockport|warrington|chester|crewe|
  knutsford|telford|shrewsbury|hereford|solihull|croydon|canary wharf|uxbridge|heathrow|gatwick|inverness|stirling`)})\\b`);
const STATES = new RegExp(`\\b(${words(`alabama|alaska|arizona|arkansas|california|colorado|connecticut|delaware|florida|georgia|hawaii|idaho|illinois|indiana|iowa|kansas|
  kentucky|louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|new hampshire|new jersey|new mexico|north carolina|
  north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|south carolina|south dakota|tennessee|texas|utah|vermont|virginia|washington|wisconsin|wyoming|
  ontario|quebec|british columbia|alberta|manitoba|saskatchewan|nova scotia|new south wales|queensland|usa|u\\.s\\.a?|uae|south korea|turkey|ivory coast`)})\\b`);
/** "Leeds, AL". Case matters, so ordinary words aren't read as states. */
const STATE_CODES = /,\s*(US|A[BKLRZ]|BC|C[AOT]|D[CE]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ABDEINOST]|N[CDEHJMSVY]|O[HKNR]|PA|QC|RI|S[CDK]|T[NX]|UT|V[AT]|W[AIVY])\b/;

/** Job sites often give a big city without its country. */
const CITIES_ABROAD = new RegExp(`\\b(${words(`dubai|abu dhabi|sharjah|riyadh|jeddah|doha|new york|nyc|san francisco|los angeles|chicago|boston|seattle|austin|dallas|houston|
  atlanta|miami|denver|toronto|vancouver|montreal|dublin|paris|berlin|munich|frankfurt|hamburg|amsterdam|rotterdam|brussels|zurich|geneva|madrid|barcelona|lisbon|
  milan|rome|vienna|prague|warsaw|krakow|wroclaw|budapest|bucharest|sofia|athens|stockholm|copenhagen|oslo|helsinki|tel aviv|cairo|nairobi|lagos|cape town|
  johannesburg|mumbai|bangalore|bengaluru|hyderabad|pune|chennai|gurgaon|gurugram|noida|delhi|manila|jakarta|kuala lumpur|bangkok|hong kong|shanghai|beijing|
  shenzhen|taipei|tokyo|osaka|seoul|sydney|melbourne|brisbane|auckland|sao paulo|mexico city|buenos aires|bogota|latinoamerica|latam|latin america|north america|apac`)})\\b`);

/** Every country's English name except the UK's. */
const COUNTRIES = (() => {
  const names = new Intl.DisplayNames("en", { type: "region", fallback: "none" });
  const letters = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
  const all = letters.flatMap((a) => letters.map((b) => a + b)).filter((c) => !["GB", "UK", "EU", "UN"].includes(c)).map((c) => names.of(c)).filter((n) => n !== undefined);
  return new RegExp(`\\b(${all.map((n) => flat(n).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`);
})();

export type Country = "uk" | "abroad" | "unknown";
export function countryOf(place: string): Country {
  const p = flat(place).replace(/u\.k\.?/g, "uk");
  const rest = p.replace(/\bnorthern ireland\b/g, "");
  if (COUNTRIES.test(rest) || STATES.test(rest) || STATE_CODES.test(place)) return UK.test(p.replace(/\bnew south wales\b/g, "")) ? "uk" : "abroad";
  if (UK.test(p) || UK_TOWNS.test(p)) return "uk";
  return CITIES_ABROAD.test(p) ? "abroad" : "unknown";
}

/** "London, Ontario" isn't London, but "London, Paris, France" includes it. */
function isNamesake(place: string, town: string): boolean {
  const next = place.slice(place.toLowerCase().indexOf(town) + town.length).split(",")[1];
  return !!next && !UK.test(next.toLowerCase()) && (COUNTRIES.test(next.toLowerCase()) || STATES.test(next.toLowerCase()) || STATE_CODES.test(`,${next}`));
}

const REMOTE = /\bremote\b|\bwork(?:ing)? from home\b|\bhome[- ]based\b|\banywhere\b|\bworldwide\b/;
const ANY_REGION = /\b(emea|europe|global|worldwide|anywhere|international)\b/;
/** How much he wants each sort of place. */
const GRADE = { first: 1, named: 0.9, remoteUk: 0.9, remoteAnywhere: 0.8, restOfUk: 0.7, remoteSomewhere: 0.5 };

/** `grade` is null when it isn't clear where the job is, and so is `uk` when that could be anywhere. */
export type Place = { name: string; grade: number | null; uk: boolean | null };

/** Parts of London that job sites give without saying London. */
const IN_LONDON = /\b(canary wharf|city of london|canada square|shoreditch|hammersmith)\b/;
const key = (s: string) => flat(s).replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** The place he'd like best out of those the job offers, or null when he hasn't listed any of them. */
export function placeOf(places: string[], wanted: string[]): Place | null {
  const wants = wanted.map((w, i) => {
    const s = w.toLowerCase();
    const remote = REMOTE.test(s);
    return {
      remoteUk: remote && UK.test(s), remoteAnywhere: remote && !UK.test(s),
      restOfUk: !remote && (/\b(rest|other|elsewhere|anywhere)\b/.test(s) || /^(the )?(uk|united kingdom)$/.test(s)),
      name: key(w), inUk: UK_TOWNS.test(s), grade: i === 0 ? GRADE.first : GRADE.named,
    };
  });
  const cities = wants.filter((w) => !w.remoteUk && !w.remoteAnywhere && !w.restOfUk);
  const wantsUk = wants.some((w) => w.restOfUk || w.inUk);

  const offered = places.flatMap((p) => p.split(/[;|•·]|\s\/\s|\s+or\s+/)).map((p) => p.trim()).filter(Boolean);
  if (!offered.length) return { name: "", grade: null, uk: null };
  const alsoAbroad = offered.some((p) => countryOf(p) === "abroad");
  const found = offered.map((name): Place | null => {
    const country = countryOf(name);
    const s = flat(name);
    if (REMOTE.test(s)) {
      if (country === "uk" && wants.some((w) => w.remoteUk || w.remoteAnywhere)) return { name, grade: GRADE.remoteUk, uk: true };
      // "Remote" beside a place abroad means remote there.
      if (country === "unknown" && alsoAbroad && !ANY_REGION.test(s)) return null;
      if (country === "unknown" && wants.some((w) => w.remoteAnywhere)) return { name, grade: ANY_REGION.test(s) ? GRADE.remoteAnywhere : GRADE.remoteSomewhere, uk: null };
      if (country === "unknown" && !ANY_REGION.test(s) && wants.some((w) => w.remoteUk)) return { name, grade: null, uk: null };
    }
    const full = `${key(name)}${IN_LONDON.test(s) && country === "uk" && !/\blondon\b/.test(s) ? " london" : ""}`;
    const city = cities.find((c) => ` ${full} `.includes(` ${c.name} `) && !(c.inUk && isNamesake(name, c.name)));
    if (city) return { name, grade: city.grade, uk: city.inUk || country === "uk" ? true : country === "abroad" ? false : null };
    if (country === "uk") {
      if (REMOTE.test(s)) return null;
      if (wants.some((w) => w.restOfUk)) return { name, grade: GRADE.restOfUk, uk: true };
      // "United Kingdom" alone could still be one of his cities.
      return wantsUk && !UK_TOWNS.test(s) ? { name, grade: null, uk: true } : null;
    }
    return country === "unknown" && !REMOTE.test(s) ? { name, grade: null, uk: null } : null;
  }).filter((p) => p !== null);
  return found.sort((a, b) => (b.grade ?? 0) - (a.grade ?? 0))[0] ?? null;
}

/** Whether a job is only in places abroad where he can already work, such as one where he is a resident. */
export function noVisaNeeded(places: string[], settled: string[] = []): boolean {
  if (places.flatMap((p) => p.split(/[;|•·]|\s\/\s|\s+or\s+/)).some((p) => countryOf(p) === "uk")) return false;
  const place = placeOf(places, settled);
  return !!place && place.uk === false;
}
