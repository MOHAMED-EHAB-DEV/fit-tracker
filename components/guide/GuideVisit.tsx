"use client";

import { useEffect, useRef } from "react";
import { api } from "@/lib/client/api";
import type { GuideStepId } from "@/lib/guide/steps";

/**
 * Reports a visit step of the getting-started guide once, when the page opens
 * while that step is still open. Best effort: a failure is silent, the step
 * simply stays open. Renders nothing.
 */
export function GuideVisit({ step, pending }: { step: GuideStepId; pending: boolean }) {
  const sent = useRef(false);
  useEffect(() => {
    if (!pending || sent.current) return;
    sent.current = true;
    void api("/api/guide", { method: "PATCH", body: { visit: step } }).catch(() => undefined);
  }, [pending, step]);
  return null;
}

export default GuideVisit;
