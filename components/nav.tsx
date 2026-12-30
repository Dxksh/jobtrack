"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LookButton } from "./look";

const PAGES = [
  ["/", "Home", "M4 11l8-7 8 7v9h-5v-6H9v6H4z"],
  ["/find", "Find jobs", "M17.5 11a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0zM16 16l4.5 4.5"],
  ["/applications", "Applications", "M6 7h12a2.5 2.5 0 0 1 2.5 2.5V17a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 17V9.5A2.5 2.5 0 0 1 6 7zM9 7V4.5h6V7M3.5 12.5h17"],
  ["/answers", "Answers", "M4 5h16v11H11l-5 4v-4H4z"],
  ["/profile", "Profile", "M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM4.5 20c1-4 4-5.5 7.5-5.5s6.5 1.5 7.5 5.5"],
] as const;

export function Nav() {
  const path = usePathname();
  const current = (href: string) => (path === href ? "page" : href === "/applications" && path.startsWith("/jobs/") ? true : undefined);
  return (
    <header className="menu">
      <Link href="/" className="brand">Jobtrack</Link>
      <Link href="/add" className="add" aria-current={current("/add")}>Add a job</Link>
      <nav aria-label="Main">
        {PAGES.map(([href, label, icon]) => (
          <Link key={href} href={href} aria-current={current(href)}><svg aria-hidden="true" viewBox="0 0 24 24"><path d={icon} /></svg>{label}</Link>
        ))}
      </nav>
      <LookButton />
    </header>
  );
}
