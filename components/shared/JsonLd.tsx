import { serializeJsonLd } from "@/lib/seo/jsonld";

/** Structured data as a plain server-rendered script tag (no client JavaScript). */
export function JsonLd({ data }: { data: unknown }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />;
}
