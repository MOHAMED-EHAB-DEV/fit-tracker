import type { Metadata } from "next";

export const SITE_NAME = "FitTracker";

/**
 * Last real change to the landing page's content (sitemap <lastmod>). Kept by
 * hand: bump it whenever the landing copy changes, never use new Date().
 */
export const LANDING_LAST_MODIFIED = "2026-11-23";

/**
 * Search-engine ownership tags for the landing page. On a vercel.app host the
 * meta-tag method is the only one available. Each tag is emitted only when its
 * variable is set.
 */
export function siteVerification(): Metadata["verification"] {
  const google = process.env.GOOGLE_SITE_VERIFICATION?.trim();
  const bing = process.env.BING_SITE_VERIFICATION?.trim();
  if (!google && !bing) return undefined;
  return {
    ...(google ? { google } : {}),
    ...(bing ? { other: { "msvalidate.01": bing } } : {}),
  };
}
