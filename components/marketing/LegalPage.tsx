import React from "react";
import Link from "next/link";
import { Wordmark } from "@/components/shared/BrandMark";
import { SkipLink } from "@/components/shared/SkipLink";
import { ThemeSwitch } from "@/components/marketing/ThemeSwitch";
import { SiteFooter } from "@/components/marketing/Sections";
import { CONTACT_URL, LEGAL_LAST_UPDATED } from "@/lib/marketing/legal";
import { cn } from "@/lib/utils";

/** Link style inside the legal text. */
export const LEGAL_LINK = "font-medium text-accent underline underline-offset-4 transition-colors hover:text-ink";

function formatUpdated(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Frame of the privacy notice and the terms: the public site's header and
 * footer around one readable column. Server-rendered, readable without
 * JavaScript.
 */
export function LegalPage({
  title,
  intro,
  contents,
  children,
}: {
  title: string;
  intro: React.ReactNode;
  /** Section ids and titles, in order, for the contents list. */
  contents: ReadonlyArray<{ id: string; title: string }>;
  children: React.ReactNode;
}) {
  return (
    <>
      <SkipLink />
      <header className="glass-chrome-top sticky top-0 z-40 pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-[62px] w-full max-w-[1120px] items-center justify-between gap-2 px-4 md:px-6">
          <Link href="/" aria-label="FitTracker home" className="flex min-h-11 items-center rounded-control">
            <Wordmark />
          </Link>
          <ThemeSwitch />
        </div>
      </header>

      <main id="main" className="mx-auto w-full max-w-[720px] px-4 pb-16 pt-10 md:px-6 md:pt-14">
        <h1 className="text-[28px] font-semibold leading-[34px] tracking-[-0.02em] text-ink md:text-[32px] md:leading-[38px]">
          {title}
        </h1>
        <p className="mt-2 text-[13px] text-ink-3">
          Last updated <time dateTime={LEGAL_LAST_UPDATED}>{formatUpdated(LEGAL_LAST_UPDATED)}</time>
        </p>
        <div className="mt-6 space-y-3 text-ink-2">{intro}</div>

        <nav aria-label="Contents" className="mt-8 rounded-card border border-line bg-surface p-5">
          <h2 className="text-section text-ink">Contents</h2>
          <ol className="mt-3 list-decimal space-y-1 ps-5 text-[14px] text-ink-2 marker:text-ink-3">
            {contents.map((item) => (
              <li key={item.id}>
                <a href={`#${item.id}`} className="inline-flex min-h-8 items-center hover:text-ink hover:underline">
                  {item.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="mt-10 space-y-10">{children}</div>

        <p className="mt-12 border-t border-line pt-6 text-[13px] text-ink-3">
          Questions about this page: use the{" "}
          <a href={CONTACT_URL} className={LEGAL_LINK} rel="noopener">
            contact page
          </a>
          .
        </p>
      </main>

      <SiteFooter />
    </>
  );
}

/** One numbered section of a legal page. */
export function LegalSection({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-24">
      <h2 id={`${id}-title`} className="text-[18px] font-semibold leading-6 text-ink">
        {title}
      </h2>
      <div className="mt-3 space-y-3 text-ink-2">{children}</div>
    </section>
  );
}

/** A plain bulleted list in the legal text. */
export function LegalList({ children, className }: { children: React.ReactNode; className?: string }) {
  return <ul className={cn("list-disc space-y-1.5 ps-5 marker:text-ink-3", className)}>{children}</ul>;
}

/** A bold lead-in at the start of a list item or paragraph. */
export function Lead({ children }: { children: React.ReactNode }) {
  return <strong className="font-semibold text-ink">{children}</strong>;
}
