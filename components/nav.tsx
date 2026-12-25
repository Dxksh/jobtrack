"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const PAGES = [["/", "Home"], ["/find", "Find jobs"], ["/applications", "Applications"], ["/answers", "Answers"], ["/profile", "Profile"]] as const;

export function Nav() {
  const path = usePathname();
  const current = (href: string) => (path === href ? "page" : href === "/applications" && path.startsWith("/jobs/") ? true : undefined);
  return (
    <header className="menu">
      <div>
        <Link href="/" className="brand">Jobtrack</Link>
        <Link href="/add" className="add" aria-current={current("/add")}>Add a job</Link>
        <nav aria-label="Main">
          {PAGES.map(([href, label]) => <Link key={href} href={href} aria-current={current(href)}>{label}</Link>)}
        </nav>
      </div>
    </header>
  );
}
