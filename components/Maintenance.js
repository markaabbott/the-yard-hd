import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { supabase } from '../lib/supabaseClient';
import { useAuth } from '../lib/AuthContext';
import Logo from './Logo';

// Maintenance mode. The owner takes the app down for customers only (staff keep
// working) or for everyone but the owner. The database refuses new bookings and
// payments from anyone it's down for; these pieces show it on the pages.
const RED = '#BA0C2F';
const OPEN_PATHS = ['/signin', '/privacy', '/terms', '/booking/confirmed'];

export function useAppStatus() {
  const { user } = useAuth();
  const [status, setStatus] = useState(null);
  const load = useCallback(async () => {
    const { data } = await supabase.rpc('app_status');
    if (data) setStatus(data);
  }, []);
  useEffect(() => { load(); }, [load, user?.id]);
  useEffect(() => { const t = setInterval(load, 120000); return () => clearInterval(t); }, [load]);
  return [status, load, setStatus];
}

export const sinceText = (d) => (d ? new Date(d).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');

// Wraps every page. Pages it's down for show the maintenance notice instead.
export function MaintenanceGate({ children }) {
  const router = useRouter();
  const { user, loading, signOut } = useAuth();
  const [status, load] = useAppStatus();
  useEffect(() => { router.events.on('routeChangeComplete', load); return () => router.events.off('routeChangeComplete', load); }, [router.events, load]);

  const down = status && status.mode !== 'off' && (status.blocked || (!loading && !user));
  if (!down || OPEN_PATHS.includes(router.pathname)) return children;
  return <MaintenancePage status={status} signedIn={!!user} onSignOut={signOut} />;
}

export function MaintenancePage({ status, signedIn, onSignOut }) {
  const phone = status.phone || '(760) 553-5996';
  return (
    <main style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <div style={{ width: '100%', maxWidth: 440, background: '#fff', border: '1px solid rgba(0,0,0,.08)', borderRadius: 12, padding: '36px 30px', display: 'flex', flexDirection: 'column', gap: 14, textAlign: 'center' }}>
        <div style={{ display: 'flex', justifyContent: 'center' }}><Logo height={48} /></div>
        <h1 style={{ fontFamily: 'Oswald, sans-serif', fontWeight: 500, fontSize: 24, textTransform: 'uppercase', letterSpacing: '.03em', margin: '6px 0 0' }}>Booking app down for maintenance</h1>
        {status.since && <div style={{ fontSize: 13, color: 'rgba(0,0,0,.5)' }}>Down since {sinceText(status.since)}</div>}
        {status.message && <p style={{ fontSize: 14.5, lineHeight: 1.6, margin: 0, whiteSpace: 'pre-line' }}>{status.message}</p>}
        <p style={{ fontSize: 14, lineHeight: 1.6, color: 'rgba(0,0,0,.65)', margin: 0 }}>
          We&rsquo;ll be back soon. Your existing bookings are still on. To book or change something now, call <a href={`tel:${phone.replace(/\D/g, '')}`}>{phone}</a>.
        </p>
        {signedIn && <button onClick={() => onSignOut()} style={{ alignSelf: 'center', border: 'none', background: 'none', color: 'rgba(0,0,0,.5)', cursor: 'pointer', fontSize: 13, textDecoration: 'underline' }}>Sign out</button>}
      </div>
    </main>
  );
}

// Staff page: a strip everyone on staff sees while the app is down.
export function MaintenanceBanner({ status, isOwner, onChange }) {
  if (!status || status.mode === 'off') return null;
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', fontSize: 13.5, padding: '10px 14px', borderRadius: 8, marginBottom: 14, background: '#FFF4DE', border: '1px solid #F0D9A8' }}>
      <span>
        <strong>{status.mode === 'customers' ? 'Down for customers' : 'Down for everyone but the owner'}</strong> since {sinceText(status.since)}.
        {' '}{status.mode === 'customers' ? 'Customers see the maintenance page; staff can keep working.' : 'Coaches and admins see the maintenance page too.'}
      </span>
      {isOwner && <button onClick={onChange} style={{ padding: '7px 12px', borderRadius: 6, border: '1px solid rgba(0,0,0,.2)', background: '#fff', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}>Change</button>}
    </div>
  );
}

// Owner only: turn the app off and on.
export function MaintenanceDialog({ status, onClose, onSaved }) {
  const [mode, setMode] = useState(status?.mode || 'off');
  const [message, setMessage] = useState(status?.message || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const OPTS = [
    ['off', 'Live', 'Everyone can book.'],
    ['customers', 'Down for customers', 'Customers see the maintenance page. Coaches, admins and you keep working.'],
    ['everyone', 'Down for everyone', 'Only you can get in. Coaches and admins see the maintenance page too.'],
  ];

  async function save() {
    setBusy(true); setErr(null);
    const { data, error } = await supabase.rpc('set_maintenance', { p_mode: mode, p_message: message.trim() || null });
    setBusy(false);
    if (error) { setErr(error.message.charAt(0).toUpperCase() + error.message.slice(1) + '.'); return; }
    onSaved(data);
  }

  return (
    <div onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }} style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(0,0,0,.45)', overflowY: 'auto' }}>
      <div style={{ minHeight: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px 16px' }}>
        <div role="dialog" aria-label="App status" style={{ background: '#fff', borderRadius: 12, width: '100%', maxWidth: 460, padding: '22px 24px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ fontFamily: 'Oswald, sans-serif', fontWeight: 500, fontSize: 20, textTransform: 'uppercase' }}>Booking app status</div>
          {status?.mode !== 'off' && status?.since && <div style={{ fontSize: 13, color: 'rgba(0,0,0,.55)' }}>Down since {sinceText(status.since)}</div>}
          {OPTS.map(([k, t, sub]) => (
            <label key={k} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '10px 12px', borderRadius: 8, cursor: 'pointer', border: `1px solid ${mode === k ? '#111' : 'rgba(0,0,0,.12)'}`, background: mode === k ? '#FAF9F7' : '#fff' }}>
              <input type="radio" name="maint" checked={mode === k} onChange={() => setMode(k)} style={{ marginTop: 3 }} />
              <span><span style={{ fontWeight: 700, fontSize: 14, color: k === 'off' ? '#14783C' : k === 'everyone' ? RED : '#8A5A00' }}>{t}</span><br /><span style={{ fontSize: 12.5, color: 'rgba(0,0,0,.6)' }}>{sub}</span></span>
            </label>
          ))}
          {mode !== 'off' && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.04em', color: 'rgba(0,0,0,.6)' }}>
              Note for customers (optional)
              <textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={3} maxLength={400} placeholder="We're updating the booking system. Back by 6 PM."
                style={{ padding: '9px 10px', borderRadius: 7, border: '1px solid rgba(0,0,0,.15)', fontSize: 14, fontWeight: 400, textTransform: 'none', letterSpacing: 0, color: '#111', fontFamily: 'inherit', resize: 'vertical' }} />
            </label>
          )}
          {err && <div style={{ fontSize: 13, color: RED }}>{err}</div>}
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <button onClick={onClose} disabled={busy} style={{ padding: '9px 14px', borderRadius: 7, border: '1px solid rgba(0,0,0,.18)', background: '#fff', fontWeight: 600, fontSize: 13, cursor: 'pointer' }}>Cancel</button>
            <button onClick={save} disabled={busy} style={{ padding: '9px 16px', borderRadius: 7, border: 'none', background: mode === 'off' ? '#14783C' : RED, color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
              {busy ? 'Saving…' : mode === 'off' ? (status?.mode === 'off' ? 'Save' : 'Bring the app back') : status?.mode === 'off' ? 'Take it down' : 'Save'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Sign-in page note, so staff know they can still get in.
export function MaintenanceNote() {
  const [status] = useAppStatus();
  if (!status || status.mode === 'off') return null;
  return (
    <div style={{ fontSize: 13, lineHeight: 1.5, padding: '10px 12px', borderRadius: 8, background: '#FFF4DE', textAlign: 'center' }}>
      <strong>Booking app down for maintenance</strong> since {sinceText(status.since)}.{status.message ? ` ${status.message}` : ''} Staff can still sign in.
    </div>
  );
}
