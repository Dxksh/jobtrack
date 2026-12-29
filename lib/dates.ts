export function today(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/** The date and time here, as YYYY-MM-DDTHH:MM. */
export const now = (d = new Date()) => `${today(d)}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

const at = (d: string) => new Date(d.length === 10 ? `${d}T12:00` : d);

export const day = (d: string) => at(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
export const longDay = (d: string) => at(d).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
export const shortDay = (d: string) => at(d).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
export const weekday = (d: string) => at(d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "long" });
export const fullDay = (d: string) => at(d).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" }).replace(",", "");
export const dayAndTime = (d: string) =>
  `${weekday(d)}, ${d.slice(11, 16)}`;

export const daysBetween = (from: string, to: string) =>
  Math.round((at(to.slice(0, 10)).getTime() - at(from.slice(0, 10)).getTime()) / 86_400_000);

export const month = (d: string) => at(d).toLocaleDateString("en-GB", { month: "long", year: "numeric" });

/** Moves a date by whole months, stopping at the end of a shorter month. */
export function addMonths(d: string, n: number): string {
  const [y, m, dayOfMonth] = d.split("-").map(Number);
  const last = new Date(y, m + n, 0).getDate();
  return today(new Date(y, m - 1 + n, Math.min(dayOfMonth, last)));
}

export function addDays(d: string, n: number): string {
  const [y, m, dayOfMonth] = d.split("-").map(Number);
  return today(new Date(y, m - 1, dayOfMonth + n));
}
