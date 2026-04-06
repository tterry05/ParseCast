import Link from "next/link";

import { getLegalLinks } from "../src/lib/legal-content";
import { APP_ADS_TXT_CONTENT, SITE_DISPLAY_NAME, SUPPORT_EMAIL } from "../src/lib/site";

const publicSurfaces: ReadonlyArray<{ href: string; title: string; body: string }> = [
  {
    href: "/privacy",
    title: "Privacy Policy",
    body: "Canonical policy text used for store review and user disclosure.",
  },
  {
    href: "/terms",
    title: "Terms & Conditions",
    body: "Canonical service terms for launch and legal compliance.",
  },
  {
    href: "/support",
    title: "Support",
    body: "Public support contact and triage guidance.",
  },
  {
    href: "/delete",
    title: "Delete Account/Data",
    body: "Signed-in privacy controls for deleting account data or permanently deleting the account.",
  },
  {
    href: "/app-ads.txt",
    title: "app-ads.txt",
    body: "AdMob publisher authorization file served from the website root.",
  },
  {
    href: "/admin/report-issues",
    title: "Admin Reported Issues",
    body: "Internal dashboard for triaging issue reports from the ParseCast mobile app.",
  },
  {
    href: "/admin/safety-rules",
    title: "Admin Safety Rules",
    body: "Internal controls for NSFW blocking and minimum text safety configuration.",
  },
];

export default function HomePage() {
  const legalLinks = getLegalLinks();

  return (
    <>
      <h1 className="title">{SITE_DISPLAY_NAME} Web Foundation</h1>
      <p className="subtitle">
        This web project provides launch-critical public pages and app store compliance surfaces.
      </p>

      <section className="cardGrid" aria-label="Public routes">
        {publicSurfaces.map((surface) => (
          <Link key={surface.href} href={surface.href} className="cardLink">
            <h2 className="cardLinkTitle">{surface.title}</h2>
            <p className="cardLinkBody">{surface.body}</p>
          </Link>
        ))}
      </section>

      <section className="markdownCard" aria-label="Launch notes">
        <pre className="markdownText">{`Support email: ${SUPPORT_EMAIL}
Legal routes: ${legalLinks.map((link) => link.route).join(", ")}
Current app-ads entry: ${APP_ADS_TXT_CONTENT}`}</pre>
      </section>
    </>
  );
}
