import React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";

export interface SectionHeaderProps {
  title: React.ReactNode;
  /** Quiet text on the right ("2 of 4 left", "3 logged"). */
  meta?: React.ReactNode;
  /** A link on the right instead of meta text. */
  action?: { label: string; href: string };
  /** Any control on the right (a quiet button) instead of meta text or a link. */
  trailing?: React.ReactNode;
  /** "sm" 13px secondary ink (default); "md" 15px ink, the simplified screens' section header. */
  size?: "sm" | "md";
  /** Heading level for the outline of the page. */
  as?: "h2" | "h3";
  id?: string;
  className?: string;
}

/** The small label above a list or card ("Meals today · 3 logged"). */
export function SectionHeader({
  title,
  meta,
  action,
  trailing,
  size = "sm",
  as: Heading = "h2",
  id,
  className,
}: SectionHeaderProps) {
  const isMd = size === "md";
  return (
    <div className={cn("flex min-h-6 items-center justify-between gap-3 px-0.5", className)}>
      <Heading id={id} className={isMd ? "text-section font-semibold text-ink" : "text-[13px] font-semibold leading-5 text-ink-2"}>
        {title}
      </Heading>
      {trailing ??
        (action ? (
          <Link
            href={action.href}
            className={cn(
              "-my-2 inline-flex min-h-11 items-center font-medium transition-colors hover:text-ink",
              isMd ? "text-[13px] text-ink-2" : "text-xs text-ink-3"
            )}
          >
            {action.label}
          </Link>
        ) : (
          meta && (
            <span className={isMd ? "text-[13px] leading-[18px] font-medium text-ink-2" : "text-xs font-medium text-ink-3"}>
              {meta}
            </span>
          )
        ))}
    </div>
  );
}

export default SectionHeader;
