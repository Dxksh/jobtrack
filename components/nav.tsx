"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const PAGES = [["/", "Home"], ["/applications", "Applications"], ["/answers", "Answers"], ["/profile", "Profile"]] as const;

export function Nav() {
  const path = usePathname();
  return (
    <header className="bar">
      <Link href="/" className="brand">Jobtrack</Link>
      <nav>
        {PAGES.map(([href, label]) => (
          <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>{label}</Link>
        ))}
      </nav>
    </header>
  );
}
