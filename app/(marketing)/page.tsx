import type { Metadata } from "next";
import { SiteHeader } from "@/components/marketing/SiteHeader";
import { InstalledAppRedirect } from "@/components/marketing/InstalledAppRedirect";
import {
  AndroidSection,
  FaqSection,
  Features,
  FinalCta,
  GymFloorFacts,
  Hero,
  SiteFooter,
  TrustSection,
} from "@/components/marketing/Sections";
import { FAQ, FEATURES } from "@/components/marketing/content";
import { JsonLd } from "@/components/shared/JsonLd";
import { SkipLink } from "@/components/shared/SkipLink";
import { configuredAppBaseUrl } from "@/lib/email";
import { landingGraph } from "@/lib/seo/jsonld";
import { SITE_NAME, siteVerification } from "@/lib/seo/site";
import { ANDROID_RELEASES_URL } from "@/services/webview-bridge";

const TITLE = "FitTracker — free workout, nutrition and habit tracker";
const DESCRIPTION =
  "Log sets in one tap, see calories left for the day, and keep your plan, habits and body trends in one calm workspace. Free to use, on the web and Android.";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESCRIPTION,
  alternates: { canonical: "/" },
  // The only public, indexed page (the app itself stays noindex).
  robots: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1, "max-video-preview": -1 },
  verification: siteVerification(),
  openGraph: {
    type: "website",
    url: "/",
    siteName: SITE_NAME,
    title: TITLE,
    description: DESCRIPTION,
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

/**
 * The public landing page. Server-rendered: it works without JavaScript; the
 * only client code is the theme switch and the installed-app redirect.
 *
 * Keep it free of Suspense boundaries above it (no app/loading.tsx): React
 * moves a large boundary's content out of the HTML flow, and crawlers that do
 * not run JavaScript then see only the fallback. scripts/check-landing-html.mjs
 * guards this after a build.
 */
export default function LandingPage() {
  const baseUrl = configuredAppBaseUrl();
  return (
    <>
      <SkipLink />
      <InstalledAppRedirect />
      <SiteHeader />
      <main id="main">
        <Hero />
        <GymFloorFacts />
        <Features />
        <AndroidSection />
        <TrustSection />
        <FaqSection />
        <FinalCta />
      </main>
      <SiteFooter />
      {baseUrl && (
        <JsonLd
          data={landingGraph({
            baseUrl,
            name: SITE_NAME,
            description: DESCRIPTION,
            features: FEATURES.map((feature) => feature.title),
            faq: FAQ,
            androidInstallUrl: ANDROID_RELEASES_URL,
          })}
        />
      )}
    </>
  );
}
