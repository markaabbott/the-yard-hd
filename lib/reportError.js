// Server-side error reports to Sentry, without the Sentry SDK: one HTTPS POST
// to the project's envelope endpoint. Set SENTRY_DSN in Vercel to turn it on;
// without it, reports are just logged.
import crypto from 'crypto';

function parseDsn(dsn) {
  try {
    const u = new URL(dsn);
    const project = u.pathname.replace(/^\/+/, '');
    return { key: u.username, url: `${u.protocol}//${u.host}/api/${project}/envelope/` };
  } catch (e) { return null; }
}

export async function reportError(err, context = {}) {
  const e = err instanceof Error ? err : new Error(typeof err === 'string' ? err : JSON.stringify(err));
  console.error('[report]', context.where || '', e.message);
  const dsn = process.env.SENTRY_DSN;
  const d = dsn && parseDsn(dsn);
  if (!d) return;
  const eventId = crypto.randomUUID().replace(/-/g, '');
  const event = {
    event_id: eventId,
    timestamp: Date.now() / 1000,
    platform: 'node',
    level: context.level || 'error',
    environment: process.env.VERCEL_ENV || 'development',
    release: process.env.VERCEL_GIT_COMMIT_SHA || undefined,
    server_name: 'vercel',
    transaction: context.where,
    tags: { where: context.where || 'unknown', ...(context.tags || {}) },
    extra: { ...(context.extra || {}), stack: e.stack },
    exception: { values: [{ type: e.name || 'Error', value: e.message }] },
  };
  const body = [JSON.stringify({ event_id: eventId, sent_at: new Date().toISOString() }), JSON.stringify({ type: 'event' }), JSON.stringify(event)].join('\n');
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 1500);
    await fetch(d.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-sentry-envelope', 'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${d.key}, sentry_client=the-yard/1.0` },
      body, signal: ctrl.signal,
    });
    clearTimeout(t);
  } catch (x) { /* never let reporting break the request */ }
}

// Wraps an API route: reports anything thrown, and any 5xx the route sends.
export function withReporting(name, handler) {
  return async function wrapped(req, res) {
    let code = 200;
    const status = res.status.bind(res);
    res.status = (c) => { code = c; return status(c); };
    const pending = [];
    for (const m of ['json', 'send']) {
      const orig = res[m].bind(res);
      res[m] = (body) => {
        if (code >= 500) pending.push(reportError(new Error((body && body.error) || String(body).slice(0, 300)), { where: name, extra: { status: code, method: req.method } }));
        return orig(body);
      };
    }
    try {
      await handler(req, res);
    } catch (e) {
      await reportError(e, { where: name, extra: { method: req.method } });
      if (!res.headersSent) res.status(500).json({ error: 'Something went wrong. Please try again, or call The Yard at (760) 553-5996.' });
    }
    await Promise.all(pending);
  };
}
