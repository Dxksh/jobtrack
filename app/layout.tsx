import type { Metadata } from "next";
import { Nav } from "@/components/nav";
import "./globals.css";

export const metadata: Metadata = { title: { default: "Jobtrack", template: "%s | Jobtrack" } };

// Every page reads the local database, so nothing may be rendered ahead of time.
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB">
      <body>
        <Nav />
        <main>{children}</main>
      </body>
    </html>
  );
}
