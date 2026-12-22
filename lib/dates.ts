export function today(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

const at = (d: string) => new Date(d.length === 10 ? `${d}T12:00` : d);

export const day = (d: string) => at(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
export const shortDay = (d: string) => at(d).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
export const dayAndTime = (d: string) =>
  `${at(d).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "long" })}, ${d.slice(11, 16)}`;

export const daysBetween = (from: string, to: string) =>
  Math.round((at(to.slice(0, 10)).getTime() - at(from.slice(0, 10)).getTime()) / 86_400_000);
