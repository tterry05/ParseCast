import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { PUBLIC_SITE_URL, SITE_DISPLAY_NAME } from "../src/lib/site";

import "./globals.css";

const navItems: ReadonlyArray<{ href: string; label: string }> = [
  { href: "/", label: "Home" },
  { href: "/delete", label: "Delete" },
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
  { href: "/support", label: "Support" },
  { href: "/admin/report-issues", label: "Admin Issues" },
  { href: "/admin/safety-rules", label: "Admin Safety" },
];

export const metadata: Metadata = {
  title: `${SITE_DISPLAY_NAME} | Public Website`,
  description: "ParseCast legal and support web surface.",
  metadataBase: new URL(PUBLIC_SITE_URL),
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <div className="shell">
          <header className="siteHeader">
            <div className="headerInner">
              <Link href="/" className="brand">
                {SITE_DISPLAY_NAME}
              </Link>
              <nav className="navLinks" aria-label="Primary">
                {navItems.map((item) => (
                  <Link key={item.href} href={item.href} className="navLink">
                    {item.label}
                  </Link>
                ))}
              </nav>
            </div>
          </header>
          <main className="content">{children}</main>
          <footer className="siteFooter">
            <div className="footerInner">{SITE_DISPLAY_NAME} public policy and support surface.</div>
          </footer>
        </div>
      </body>
    </html>
  );
}
