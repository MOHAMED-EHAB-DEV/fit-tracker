/**
 * Spinner while the onboarding page reads the signed-in user. It lives here, not
 * in app/loading.tsx: a root loading file wraps every route in a Suspense
 * boundary, and React then moves the landing page's content out of the HTML flow.
 */
export default function OnboardingLoading() {
  return (
    <div role="status" aria-label="Loading" className="flex min-h-dvh items-center justify-center bg-canvas">
      <div className="h-9 w-9 animate-spin rounded-full border-[3px] border-line border-t-ink motion-reduce:animate-none" />
    </div>
  );
}
