/**
 * JSON-LD for the public landing page. Pure and import-free so tests can call it.
 *
 * Every value must match what the page shows: no ratings, reviews, dates,
 * version or organization, because none of them appear on the page.
 */

export interface LandingFaqItem {
  readonly question: string;
  readonly answer: string;
}

export interface LandingGraphInput {
  /** Absolute origin without a trailing slash, e.g. https://example.com */
  baseUrl: string;
  name: string;
  description: string;
  features: readonly string[];
  faq: readonly LandingFaqItem[];
  androidInstallUrl: string;
}

export function landingGraph({ baseUrl, name, description, features, faq, androidInstallUrl }: LandingGraphInput) {
  const url = `${baseUrl}/`;
  const websiteId = `${baseUrl}/#website`;
  const appId = `${baseUrl}/#app`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": websiteId,
        url,
        name,
        inLanguage: "en",
      },
      {
        "@type": "WebApplication",
        "@id": appId,
        name,
        url,
        description,
        applicationCategory: "HealthApplication",
        operatingSystem: "Web browser, Android",
        isAccessibleForFree: true,
        offers: { "@type": "Offer", price: 0, priceCurrency: "USD" },
        featureList: [...features],
        installUrl: androidInstallUrl,
      },
      {
        "@type": "FAQPage",
        "@id": `${baseUrl}/#faq`,
        isPartOf: { "@id": websiteId },
        about: { "@id": appId },
        mainEntity: faq.map((item) => ({
          "@type": "Question",
          name: item.question,
          acceptedAnswer: { "@type": "Answer", text: item.answer },
        })),
      },
    ],
  };
}

/** JSON for a <script type="application/ld+json">; "<" is escaped so no string can close the tag. */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
