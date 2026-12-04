import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { authFetch } from '../lib/authFetch';
import PaymentForm from './PaymentForm';
import PromoCodeField from './PromoCodeField';
import HelpLine from './HelpLine';
import { report } from '../lib/clientReport';

const RED = '#BA0C2F';
const money = (c) => `$${(c / 100).toFixed(c % 100 ? 2 : 0)}`;
const STATUS = {
  confirmed: { t: 'Confirmed', bg: '#E8F0EA', fg: '#14783C' },
  pending_payment: { t: 'Payment needed', bg: '#FFF4DE', fg: '#8A5A00' },
  waitlisted: { t: 'Waitlist', bg: '#F2F0ED', fg: 'rgba(0,0,0,.65)' },
};

// Clinics, camps and lesson series: browse, sign a player up and pay, and
// manage your registrations (waitlist, pay for an offered spot, cancel).
export default function ClinicsSection({ userId, waivers, settings, tz, onAddPlayer }) {
  const [clinics, setClinics] = useState(null);
  const [mine, setMine] = useState([]);
  const [open, setOpen] = useState(null);       // clinic being signed up for
  const [msg, setMsg] = useState(null);
  const [err, setErr] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [confirm, setConfirm] = useState(null); // registration to cancel
  const [pay, setPay] = useState(null);         // { clientSecret, title, amount }

  const fmtDay = (d) => new Date(d).toLocaleDateString(undefined, { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric' });
  const fmtTime = (d) => new Date(d).toLocaleTimeString([], { timeZone: tz, hour: 'numeric', minute: '2-digit' });

  const load = useCallback(async () => {
    const [{ data: list, error }, { data: regs }] = await Promise.all([
      supabase.rpc('list_clinics', { p_include_past: false }),
      supabase.from('clinic_registrations').select('id, clinic_id, participant_name, status, waitlist_position, offered_at, created_at')
        .eq('user_id', userId).in('status', ['pending_payment', 'confirmed', 'waitlisted']).order('created_at'),
    ]);
    if (error) { setErr(error.message); return; }
    setClinics(list || []);
    setMine(regs || []);
  }, [userId]);
  useEffect(() => { load(); }, [load]);

  async function payFor(reg, clinic) {
    setErr(null); setBusyId(reg.id);
    const { data, error } = await supabase.rpc('clinic_checkout', { p_registration_id: reg.id });
    if (error) { setBusyId(null); setErr(error.message); return; }
    const r = await fetch('/api/create-payment-intent', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paymentId: data.payment_id }) });
    const json = await r.json().catch(() => ({ error: 'The card form could not load.' }));
    setBusyId(null);
    if (json.error || !json.clientSecret) { report('Clinic card form did not load', { error: json.error }); setErr(json.error || 'The card form could not load.'); return; }
    setPay({ clientSecret: json.clientSecret, title: `${clinic?.title || 'Clinic'} · ${reg.participant_name}`, amount: data.amount_cents });
  }

  async function cancel(reg) {
    setConfirm(null); setErr(null); setBusyId(reg.id);
    const r = await authFetch('/api/clinic-cancel', { method: 'POST', body: JSON.stringify({ registrationId: reg.id }) });
    const b = await r.json().catch(() => ({}));
    setBusyId(null);
    if (!r.ok) { setErr(b.error || 'Could not cancel.'); return; }
    setMsg(b.refundCents ? `${reg.participant_name}'s spot is canceled. ${money(b.refundCents)} is on its way back to your card.` : `${reg.participant_name}'s spot is canceled.`);
    load();
  }

  if (clinics === null) return <div style={{ fontSize: 14, color: 'rgba(0,0,0,.4)' }}>{err || 'Loading clinics…'}</div>;
  const byId = new Map(clinics.map((c) => [c.id, c]));

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {msg && <div style={{ fontSize: 13.5, padding: '10px 12px', borderRadius: 8, background: '#E8F0EA' }}>{msg}</div>}
      {err && <div style={{ fontSize: 13.5, color: RED }}>{err.charAt(0).toUpperCase() + err.slice(1)}</div>}

      {mine.length > 0 && (
        <div style={{ background: '#fff', border: '1px solid rgba(0,0,0,.1)', borderRadius: 10, padding: '14px 16px' }}>
          <div style={head}>Your clinics</div>
          {mine.map((r) => {
            const c = byId.get(r.clinic_id);
            const st = STATUS[r.status];
            const offered = r.status === 'pending_payment' && r.offered_at;
            return (
              <div key={r.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', padding: '10px 0', borderTop: '1px solid rgba(0,0,0,.06)' }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 14.5, fontWeight: 700 }}>
                    {c?.title || 'Clinic'} · {r.participant_name}
                    <span style={{ marginLeft: 8, padding: '2px 8px', borderRadius: 999, fontSize: 10.5, fontWeight: 700, letterSpacing: '.05em', textTransform: 'uppercase', background: st.bg, color: st.fg }}>
                      {r.status === 'waitlisted' ? `Waitlist #${r.waitlist_position}` : offered ? 'Spot open: pay to keep it' : st.t}
                    </span>
                  </div>
                  {c?.first_at && <div style={{ fontSize: 12.5, color: 'rgba(0,0,0,.55)' }}>Starts {fmtDay(c.first_at)}, {fmtTime(c.first_at)}{offered ? ` · pay by ${fmtDay(new Date(new Date(r.offered_at).getTime() + 48 * 3.6e6))}` : ''}</div>}
                </div>
                <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                  {r.status === 'pending_payment' && <button onClick={() => payFor(r, c)} disabled={busyId === r.id} style={smallRed}>{busyId === r.id ? 'Loading…' : `Pay ${c ? money(c.price_cents) : ''}`}</button>}
                  {confirm === r.id
                    ? <span style={{ fontSize: 13 }}>Cancel this spot? <button onClick={() => cancel(r)} style={{ ...link, color: RED }}>Yes, cancel</button> · <button onClick={() => setConfirm(null)} style={link}>Keep</button></span>
                    : <button onClick={() => setConfirm(r.id)} disabled={busyId === r.id} style={link}>Cancel</button>}
                </div>
              </div>
            );
          })}
          <div style={{ fontSize: 12, color: 'rgba(0,0,0,.5)', marginTop: 6 }}>
            Cancel {settings?.cancel_free_hours ?? 72}+ hours before the first session for a full refund (less the card fee), 50% between {settings?.cancel_free_hours ?? 72} and {settings?.cancel_half_hours ?? 48} hours, none after that.
          </div>
        </div>
      )}

      {clinics.length === 0 ? (
        <div style={{ fontSize: 14, lineHeight: 1.6, color: 'rgba(0,0,0,.6)', padding: '18px 0' }}>No clinics are scheduled right now. Check back soon, or call us about private lessons.</div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 320px), 1fr))', gap: 12 }}>
          {clinics.map((c) => {
            const left = Math.max(0, c.capacity - c.taken);
            const closed = c.registration_closes_at && new Date(c.registration_closes_at) < new Date();
            const started = c.first_at && new Date(c.first_at) < new Date();
            return (
              <div key={c.id} style={{ background: '#fff', border: '1px solid rgba(0,0,0,.1)', borderRadius: 10, padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'baseline' }}>
                  <div style={{ fontFamily: 'Oswald, sans-serif', fontWeight: 500, fontSize: 20, textTransform: 'uppercase', lineHeight: 1.15 }}>{c.title}</div>
                  <div style={{ fontSize: 20, fontWeight: 700 }}>{money(c.price_cents)}</div>
                </div>
                <div style={{ fontSize: 12.5, color: 'rgba(0,0,0,.6)' }}>
                  {[c.age_min || c.age_max ? `Ages ${c.age_min ?? ''}${c.age_max ? `–${c.age_max}` : '+'}` : null, c.level, c.coach ? `Coach ${c.coach}` : null,
                    `${c.sessions.length} session${c.sessions.length === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}
                </div>
                {c.description && <div style={{ fontSize: 13.5, lineHeight: 1.55, color: 'rgba(0,0,0,.75)', whiteSpace: 'pre-line' }}>{c.description}</div>}
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.6 }}>
                  {c.sessions.slice(0, 8).map((s) => <li key={s.id}>{fmtDay(s.starts_at)}, {fmtTime(s.starts_at)} – {fmtTime(s.ends_at)}</li>)}
                  {c.sessions.length > 8 && <li>…and {c.sessions.length - 8} more</li>}
                </ul>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginTop: 4 }}>
                  <span style={{ fontSize: 12.5, fontWeight: 700, color: left ? '#14783C' : '#8A5A00' }}>
                    {closed || started ? 'Registration closed' : left ? `${left} spot${left === 1 ? '' : 's'} left` : `Full · ${c.waitlist} on the waitlist`}
                  </span>
                  {!closed && !started && <button onClick={() => { setOpen(c); setMsg(null); }} style={smallRed}>{left ? 'Sign up' : 'Join waitlist'}</button>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {open && <SignUp clinic={open} waivers={waivers} settings={settings} onAddPlayer={onAddPlayer}
        onClose={() => setOpen(null)}
        onDone={(text) => { setOpen(null); setMsg(text); load(); }} />}

      {pay && (
        <Modal onClose={() => setPay(null)}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
            <div style={{ fontFamily: 'Oswald, sans-serif', fontWeight: 500, fontSize: 18, textTransform: 'uppercase' }}>{pay.title}</div>
            <div style={{ fontWeight: 700 }}>{money(pay.amount)}</div>
          </div>
          <PaymentForm clientSecret={pay.clientSecret} onSuccess={() => { setPay(null); setMsg('Payment received. You’re in, and a receipt is on its way.'); setTimeout(load, 2500); }} />
        </Modal>
      )}
    </section>
  );
}

function SignUp({ clinic, waivers, settings, onAddPlayer, onClose, onDone }) {
  const [waiverId, setWaiverId] = useState(waivers?.[0]?.id || '');
  const [answers, setAnswers] = useState({});
  const [promo, setPromo] = useState(null);
  const [working, setWorking] = useState(false);
  const [err, setErr] = useState(null);
  const [clientSecret, setClientSecret] = useState(null);
  const full = clinic.taken >= clinic.capacity;
  const price = Math.max(0, clinic.price_cents - (promo?.discountCents || 0));
  const missing = clinic.fields.filter((f) => f.required && !String(answers[f.id] || '').trim());
  const ready = waiverId && missing.length === 0 && !working;
  const player = (waivers || []).find((w) => w.id === waiverId)?.participant_name;

  async function submit() {
    setWorking(true); setErr(null);
    const { data, error } = await supabase.rpc('register_for_clinic', {
      p_clinic_id: clinic.id, p_participant_name: player, p_waiver_id: waiverId,
      p_responses: clinic.fields.map((f) => ({ field_id: f.id, value: answers[f.id] || '' })),
      p_discount_code: promo?.code || null,
    });
    if (error) { setWorking(false); setErr(error.message); return; }
    if (data.status === 'waitlisted') { onDone(`${player} is #${data.waitlist_position} on the waitlist for ${clinic.title}. We'll email you if a spot opens. You won't be charged unless you claim it.`); return; }
    if (data.status === 'confirmed') { onDone(`${player} is signed up for ${clinic.title}. A confirmation email is on its way.`); return; }
    const r = await fetch('/api/create-payment-intent', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paymentId: data.payment_id }) });
    const json = await r.json().catch(() => ({ error: 'The card form could not load.' }));
    setWorking(false);
    if (json.error || !json.clientSecret) { report('Clinic card form did not load', { error: json.error }); setErr(json.error || 'The card form could not load. Your spot is held for 30 minutes; try Pay under Your clinics.'); return; }
    setClientSecret(json.clientSecret);
  }

  return (
    <Modal onClose={working ? null : onClose}>
      <div style={{ fontFamily: 'Oswald, sans-serif', fontWeight: 500, fontSize: 20, textTransform: 'uppercase' }}>{clinic.title}</div>
      {clientSecret ? (
        <>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}><span>{player}</span><strong>{money(price)}</strong></div>
          <PaymentForm clientSecret={clientSecret} onSuccess={() => onDone(`Payment received. ${player} is signed up for ${clinic.title}, and a receipt is on its way.`)} />
          <div style={{ fontSize: 12, color: 'rgba(0,0,0,.5)' }}>Your spot is held for 30 minutes while you pay.</div>
        </>
      ) : (
        <>
          {full && <div style={{ fontSize: 13, padding: '9px 12px', borderRadius: 8, background: '#FFF4DE' }}>This clinic is full. Join the waitlist and we'll email you if a spot opens. No charge until you claim it.</div>}
          <label style={lab}>Player
            {waivers?.length
              ? <select value={waiverId} onChange={(e) => setWaiverId(e.target.value)} style={field}>
                  {waivers.map((w) => <option key={w.id} value={w.id}>{w.participant_name}</option>)}
                </select>
              : <span style={{ fontSize: 13.5, fontWeight: 400 }}>No players on your waiver yet.</span>}
          </label>
          <button onClick={() => { onClose(); onAddPlayer?.(); }} style={{ ...link, color: RED, fontWeight: 700, textDecoration: 'none', alignSelf: 'flex-start' }}>+ Add a player to your waiver</button>
          {clinic.fields.map((f) => (
            <label key={f.id} style={lab}>{f.label}{f.required ? ' *' : ''}
              <input value={answers[f.id] || ''} onChange={(e) => setAnswers((a) => ({ ...a, [f.id]: e.target.value }))} maxLength={300} style={field} />
              {f.help && <span style={{ fontSize: 12, fontWeight: 400, textTransform: 'none', letterSpacing: 0, color: 'rgba(0,0,0,.5)' }}>{f.help}</span>}
            </label>
          ))}
          {!full && settings?.promo_codes_enabled !== false && clinic.price_cents > 0 && (
            <PromoCodeField purpose="clinic" grossCents={clinic.price_cents} applied={promo} onApply={setPromo} disabled={working} />
          )}
          {err && <div style={{ fontSize: 13, color: RED }}>{err.charAt(0).toUpperCase() + err.slice(1)}</div>}
          {err && <HelpLine compact phone={settings?.phone || undefined} />}
          <button onClick={submit} disabled={!ready} style={{ ...bigRed, opacity: ready ? 1 : 0.55 }}>
            {working ? 'Saving…' : full ? 'Join the waitlist' : price === 0 ? 'Sign up' : `Continue to payment · ${money(price)}`}
          </button>
        </>
      )}
    </Modal>
  );
}

function Modal({ children, onClose }) {
  return (
    <div onMouseDown={(e) => { if (e.target === e.currentTarget && onClose) onClose(); }} style={{ position: 'fixed', inset: 0, zIndex: 30, background: 'rgba(0,0,0,.45)', overflowY: 'auto' }}>
      <div style={{ minHeight: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px 16px' }}>
        <div role="dialog" aria-label="Clinic" style={{ position: 'relative', background: '#fff', borderRadius: 12, width: '100%', maxWidth: 460, padding: '22px 24px', display: 'flex', flexDirection: 'column', gap: 14, boxShadow: '0 24px 60px rgba(0,0,0,.22)' }}>
          {onClose && <button onClick={onClose} aria-label="Close" style={{ position: 'absolute', top: 14, right: 16, border: 'none', background: 'none', fontSize: 22, color: 'rgba(0,0,0,.4)', cursor: 'pointer' }}>×</button>}
          {children}
        </div>
      </div>
    </div>
  );
}

const head = { fontFamily: 'Oswald, sans-serif', fontWeight: 500, fontSize: 13, letterSpacing: '.12em', textTransform: 'uppercase', color: RED, marginBottom: 4 };
const lab = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.04em', color: 'rgba(0,0,0,.6)' };
const field = { padding: '10px 11px', borderRadius: 7, border: '1px solid rgba(0,0,0,.15)', fontSize: 14.5, fontWeight: 400, textTransform: 'none', letterSpacing: 0, color: '#111', background: '#fff' };
const smallRed = { padding: '9px 14px', borderRadius: 7, border: 'none', background: RED, color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap' };
const bigRed = { padding: '13px 16px', borderRadius: 7, border: 'none', background: RED, color: '#fff', fontFamily: 'Oswald, sans-serif', fontWeight: 500, fontSize: 15, letterSpacing: '.08em', textTransform: 'uppercase', cursor: 'pointer' };
const link = { border: 'none', background: 'none', padding: 0, fontSize: 13, color: 'rgba(0,0,0,.6)', textDecoration: 'underline', cursor: 'pointer' };
