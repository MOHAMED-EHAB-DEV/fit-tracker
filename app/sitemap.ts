import type { MetadataRoute } from "next";
import { configuredAppBaseUrl } from "@/lib/email";
import { LANDING_LAST_MODIFIED } from "@/lib/seo/site";

/** One public page: the landing page. Needs APP_URL (or Vercel's production URL) for absolute links. */
export default function sitemap(): MetadataRoute.Sitemap {
  const base = configuredAppBaseUrl();
  if (!base) return [];
  // Google ignores changefreq and priority; lastmod is the real content date.
  return [{ url: `${base}/`, lastModified: LANDING_LAST_MODIFIED }];
}
