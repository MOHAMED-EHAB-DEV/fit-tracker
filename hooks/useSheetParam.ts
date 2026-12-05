"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { readSheetParam } from "@/lib/guide/links";

/**
 * Opens a sheet when the page loads with "?sheet=<name>" (the guide's links),
 * then drops the parameter from the address so a reload or a refresh does not
 * open it again. The same idea as Eat's "?add=manual".
 */
export function useSheetParam(name: string, open: () => void, enabled: boolean = true) {
  const router = useRouter();
  const pathname = usePathname();
  // Read from the router so a link to the same page ("/dashboard?sheet=water" from Today) also opens it.
  const search = useSearchParams().toString();
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  });

  useEffect(() => {
    if (!enabled) return;
    const { matches, rest } = readSheetParam(search, name);
    if (!matches) return;
    openRef.current();
    router.replace(rest ? `${pathname}?${rest}` : pathname, { scroll: false });
  }, [enabled, name, pathname, router, search]);
}

export default useSheetParam;
