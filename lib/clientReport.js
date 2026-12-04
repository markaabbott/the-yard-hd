// Browser-side: send a handled problem to Sentry (if the Sentry loader is on the page).
export function report(message, extra) {
  if (/^E2E test/.test(String(extra?.error || ''))) return; // the nightly checks' stand-in failure
  try { if (typeof window !== 'undefined' && window.Sentry) window.Sentry.captureMessage(message, { level: 'error', extra }); } catch (e) { /* ignore */ }
}
