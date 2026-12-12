/**
 * Issue #7523 — SupraSec seeding dispatch: what a seeding dispatch
 * must carry. A seeding run is a privileged write (it defines job
 * definitions and provider rows in D1), so the dispatch carries an
 * authenticated acting identity resolved from the session — never
 * a forged, absent, or service-default identity — and the run
 * record carries that identity as its trigger principal.
 */
export function requireSeedingDispatchIdentity(
  actingLogin: string | undefined | null,
): string {
  if (!actingLogin || !actingLogin.trim()) {
    throw new Error(
      "Seeding dispatch requires an authenticated acting identity.",
    );
  }
  return actingLogin;
}
