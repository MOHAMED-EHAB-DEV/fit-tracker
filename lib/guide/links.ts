/**
 * Links of the getting-started guide. Pure (no React, no server), so the
 * client and the tests share them.
 */
import { GUIDE_ANDROID_IN_APP, type GuideState, type GuideStepDefinition, type GuideStepId } from "@/lib/guide/steps";

/** Query parameter a page reads on load to open one of its sheets ("?sheet=water"). */
export const SHEET_PARAM = "sheet";

/** The guide sheet itself, opened on Today ("/dashboard?sheet=guide"). */
export const GUIDE_SHEET = "guide";
export const GUIDE_SHEET_HREF = `/dashboard?${SHEET_PARAM}=${GUIDE_SHEET}`;

/** Where a step's button goes: the Android variant inside the app, plus "?sheet=" when the step opens a sheet. */
export function guideStepHref(step: GuideStepDefinition, isNative: boolean): string {
  const href = isNative && step.link.androidHref ? step.link.androidHref : step.link.href;
  if (!step.link.sheet || /^https?:\/\//.test(href)) return href;
  const [path, query = ""] = href.split("?");
  const params = new URLSearchParams(query);
  params.set(SHEET_PARAM, step.link.sheet);
  return `${path}?${params.toString()}`;
}

/** Whether the step's button leaves the app (the releases page on the web). */
export function isExternalGuideLink(step: GuideStepDefinition, isNative: boolean): boolean {
  return Boolean(step.link.external) && !(isNative && step.link.androidHref);
}

/** Title and copy as shown on this platform (the Android step is about widgets inside the app). */
export function guideStepCopy(step: GuideStepDefinition, isNative: boolean) {
  const inApp = isNative && step.id === "android";
  return {
    title: inApp && step.androidTitle ? step.androidTitle : step.title,
    summary: inApp ? GUIDE_ANDROID_IN_APP.summary : (step.summary ?? ""),
    how: inApp ? [...GUIDE_ANDROID_IN_APP.how] : (step.how ?? []),
    buttonLabel: inApp ? GUIDE_ANDROID_IN_APP.buttonLabel : (step.buttonLabel ?? "Open"),
  };
}

/**
 * Reads "?sheet=<name>" from a query string. Returns whether it asks for
 * `name`, and the query string without the parameter (to replace the address,
 * so a reload does not open the sheet again).
 */
export function readSheetParam(search: string, name: string): { matches: boolean; rest: string } {
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  if (params.get(SHEET_PARAM) !== name) return { matches: false, rest: params.toString() };
  params.delete(SHEET_PARAM);
  return { matches: true, rest: params.toString() };
}

/** Whether the card shows on Today: while the guide is neither hidden nor complete. */
export function showGuideCard(state: Pick<GuideState, "hidden" | "complete">): boolean {
  return !state.hidden && !state.complete;
}

/** The group that starts open in the guide sheet: the first one with an open step (else the first group). */
export function initialOpenGroup(state: Pick<GuideState, "steps">): string | null {
  const open = state.steps.find((step) => step.status === "open");
  return open ? open.group : (state.steps[0]?.group ?? null);
}

/** Done (or skipped) and total steps of one group. */
export function groupProgress(state: Pick<GuideState, "steps">, group: string): { done: number; total: number } {
  const steps = state.steps.filter((step) => step.group === group);
  return { done: steps.filter((step) => step.status !== "open").length, total: steps.length };
}

/**
 * Whether a visit step still needs to be reported, from the ids already
 * recorded on the user. Null means the stored state could not be read: then
 * nothing is reported.
 */
export function isVisitPending(recorded: ReadonlySet<string> | readonly string[] | null, stepId: GuideStepId): boolean {
  if (recorded === null) return false;
  const set = recorded instanceof Set ? recorded : new Set(recorded as readonly string[]);
  return !set.has(stepId);
}
