import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';

// Promo codes tab (owners and admins): turn codes on or off for everyone,
// create codes, and see how much each one has been used.
const RED = '#BA0C2F';
const KINDS = [['drop_in', 'Drop-in'], ['party', 'Parties'], ['membership', 'Memberships'], ['team', 'Team practice'], ['clinic', 'Clinics']];
const money = (c) => `$${(c / 100).toFixed(c % 100 ? 2 : 0)}`;
const fmt = (d) => (d ? new Date(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '');
const blank = { code: '', kind: 'percent', value: '', applies: ['drop_in', 'party', 'membership', 'team', 'clinic'], max: '', once: true, starts: '', expires: '' };

export default function StaffPromoCodes() {
  const [enabled, setEnabled] = useState(null);
  const [codes, setCodes] = useState(null);
  const [stats, setStats] = useState({});
  const [form, setForm] = useState(null);
  const [err, setErr] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null); // code id to delete

  const load = useCallback(async () => {
    const [{ data: s }, { data: c, error }, { data: st }] = await Promise.all([
      supabase.from('facility_settings').select('promo_codes_enabled').eq('id', 1).single(),
      supabase.from('discount_codes').select('*').order('created_at', { ascending: false }),
      supabase.rpc('promo_code_stats'),
    ]);
    if (error) { setErr(error.message); return; }
    setEnabled(s?.promo_codes_enabled !== false);
    setCodes(c || []);
    setStats(Object.fromEntries((st || []).map((x) => [x.code_id, x])));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function toggleAll() {
    setErr(null);
    const { error } = await supabase.rpc('set_promo_codes_enabled', { p_on: !enabled });
    if (error) setErr(error.message); else { setEnabled(!enabled); setMsg(!enabled ? 'Customers can use promo codes again.' : 'Promo codes are switched off. Customers won’t see the promo code box.'); }
  }

  async function save() {
    setErr(null);
    const f = form;
    const code = f.code.trim().toUpperCase();
    const v = Number(f.value);
    if (!/^[A-Z0-9-]{3,30}$/.test(code)) return setErr('Use 3–30 letters, numbers, or dashes for the code.');
    if (!(v > 0) || (f.kind === 'percent' && v > 100)) return setErr(f.kind === 'percent' ? 'Percent off must be 1 to 100.' : 'Enter the dollar amount off.');
    if (!f.applies.length) return setErr('Pick at least one kind of booking.');
    if (f.starts && f.expires && f.expires < f.starts) return setErr('The end date is before the start date.');
    setBusy(true);
    const { error } = await supabase.from('discount_codes').insert({
      code,
      kind: f.kind,
      value: f.kind === 'percent' ? Math.round(v) : Math.round(v * 100),
      applies_to: f.applies,
      max_redemptions: f.max ? Number(f.max) : null,
      per_user_limit: f.once ? 1 : null,
      starts_at: f.starts ? new Date(`${f.starts}T00:00:00`).toISOString() : null,
      expires_at: f.expires ? new Date(`${f.expires}T23:59:59`).toISOString() : null,
    });
    setBusy(false);
    if (error) return setErr(/duplicate|unique/i.test(error.message) ? `There's already a code called ${code}.` : error.message);
    setForm(null); setMsg(`${code} created.`); load();
  }

  async function setActive(c, active) {
    setErr(null);
    const { error } = await supabase.from('discount_codes').update({ active }).eq('id', c.id);
    if (error) setErr(error.message); else load();
  }
  async function remove(id) {
    setConfirm(null); setErr(null);
    const { error } = await supabase.from('discount_codes').delete().eq('id', id);
    if (error) setErr('That code has been used, so it can only be switched off.'); else load();
  }

  if (!codes) return <div style={{ color: 'rgba(0,0,0,.4)', fontSize: 14 }}>{err || 'Loading promo codes…'}</div>;
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18, maxWidth: 900 }}>
      <div style={{ ...card, padding: '16px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: 15 }}>Accept promo codes</div>
          <div style={{ fontSize: 13, color: 'rgba(0,0,0,.6)', marginTop: 2 }}>
            {enabled ? 'On. Customers see a “Have a promo code?” box when they book or buy.' : 'Off. The promo code box is hidden and no code works, even active ones.'}
          </div>
        </div>
        <button role="switch" aria-checked={enabled} onClick={toggleAll} aria-label="Accept promo codes"
          style={{ width: 52, height: 30, borderRadius: 15, border: 'none', background: enabled ? '#14783C' : 'rgba(0,0,0,.25)', position: 'relative', cursor: 'pointer', flex: 'none' }}>
          <span style={{ position: 'absolute', top: 3, left: enabled ? 25 : 3, width: 24, height: 24, borderRadius: 12, background: '#fff', transition: 'left .15s' }} />
        </button>
      </div>

      {msg && <div style={{ fontSize: 13.5, padding: '9px 12px', borderRadius: 8, background: '#E8F0EA' }}>{msg}</div>}
      {err && <div style={{ fontSize: 13.5, color: RED }}>{err}</div>}

      {form ? (
        <div style={{ ...card, padding: '18px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={label}>New promo code</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
            <label style={lab}>Code
              <input value={form.code} onChange={(e) => set('code', e.target.value.toUpperCase())} placeholder="e.g. SPRING10" maxLength={30} style={field} />
            </label>
            <label style={lab}>Discount
              <div style={{ display: 'flex', gap: 6 }}>
                <select value={form.kind} onChange={(e) => set('kind', e.target.value)} style={{ ...field, width: 110 }}>
                  <option value="percent">% off</option>
                  <option value="fixed_cents">$ off</option>
                </select>
                <input type="number" min="1" max={form.kind === 'percent' ? 100 : undefined} step={form.kind === 'percent' ? 1 : 0.01} value={form.value}
                  onChange={(e) => set('value', e.target.value)} placeholder={form.kind === 'percent' ? '10' : '15.00'} style={{ ...field, flex: 1, minWidth: 0 }} />
              </div>
            </label>
            <label style={lab}>Total uses (blank = no limit)
              <input type="number" min="1" value={form.max} onChange={(e) => set('max', e.target.value)} placeholder="No limit" style={field} />
            </label>
            <label style={lab}>Starts (optional)
              <input type="date" value={form.starts} onChange={(e) => set('starts', e.target.value)} style={field} />
            </label>
            <label style={lab}>Ends (optional)
              <input type="date" value={form.expires} onChange={(e) => set('expires', e.target.value)} style={field} />
            </label>
          </div>
          <div>
            <div style={{ ...lab, marginBottom: 6 }}>Works on</div>
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
              {KINDS.map(([k, t]) => (
                <label key={k} style={chk}><input type="checkbox" checked={form.applies.includes(k)} onChange={(e) => set('applies', e.target.checked ? [...form.applies, k] : form.applies.filter((x) => x !== k))} style={box} />{t}</label>
              ))}
            </div>
          </div>
          <label style={chk}><input type="checkbox" checked={form.once} onChange={(e) => set('once', e.target.checked)} style={box} />Each customer can use it once</label>
          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={save} disabled={busy} style={{ ...btn, background: RED, color: '#fff', border: 'none' }}>{busy ? 'Saving…' : 'Create code'}</button>
            <button onClick={() => { setForm(null); setErr(null); }} style={btn}>Cancel</button>
          </div>
        </div>
      ) : (
        <button onClick={() => { setForm(blank); setMsg(null); }} style={{ ...btn, alignSelf: 'flex-start', background: RED, color: '#fff', border: 'none' }}>+ New promo code</button>
      )}

      {codes.length === 0 ? (
        <div style={{ fontSize: 14, color: 'rgba(0,0,0,.55)' }}>No promo codes yet.</div>
      ) : (
        <div style={{ ...card, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13.5, minWidth: 640 }}>
            <thead>
              <tr style={{ textAlign: 'left', color: 'rgba(0,0,0,.55)', fontSize: 11.5, textTransform: 'uppercase', letterSpacing: '.06em' }}>
                {['Code', 'Discount', 'Works on', 'Used', 'Given', 'Dates', 'On', ''].map((h) => <th key={h} style={{ padding: '10px 12px', fontWeight: 700 }}>{h}</th>)}
              </tr>
            </thead>
            <tbody>
              {codes.map((c) => {
                const st = stats[c.id];
                const ended = c.expires_at && new Date(c.expires_at) < new Date();
                const usedUp = c.max_redemptions && c.times_redeemed >= c.max_redemptions;
                return (
                  <tr key={c.id} style={{ borderTop: '1px solid rgba(0,0,0,.07)', opacity: c.active && !ended && !usedUp ? 1 : 0.6 }}>
                    <td style={td}><strong style={{ letterSpacing: '.04em' }}>{c.code}</strong>{ended ? <div style={tag}>Ended</div> : usedUp ? <div style={tag}>Used up</div> : null}</td>
                    <td style={td}>{c.kind === 'percent' ? `${c.value}% off` : `${money(c.value)} off`}{c.per_user_limit ? <div style={sub}>once per customer</div> : null}</td>
                    <td style={td}>{c.applies_to.length === 4 ? 'Everything' : c.applies_to.map((k) => KINDS.find((x) => x[0] === k)?.[1] || k).join(', ')}</td>
                    <td style={td}>{c.times_redeemed}{c.max_redemptions ? ` of ${c.max_redemptions}` : ''}</td>
                    <td style={td}>{money(Number(st?.given_cents || 0))}</td>
                    <td style={td}>{c.starts_at || c.expires_at ? `${c.starts_at ? fmt(c.starts_at) : 'Now'} – ${c.expires_at ? fmt(c.expires_at) : 'no end'}` : 'Any time'}</td>
                    <td style={td}>
                      <input type="checkbox" checked={c.active} onChange={(e) => setActive(c, e.target.checked)} aria-label={`${c.code} on`} style={box} />
                    </td>
                    <td style={{ ...td, textAlign: 'right' }}>
                      {c.times_redeemed === 0 && !st && (confirm === c.id
                        ? <span style={{ whiteSpace: 'nowrap' }}><button onClick={() => remove(c.id)} style={{ ...link, color: RED }}>Delete</button> · <button onClick={() => setConfirm(null)} style={link}>Keep</button></span>
                        : <button onClick={() => setConfirm(c.id)} style={link}>Delete</button>)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div style={{ fontSize: 12.5, color: 'rgba(0,0,0,.55)', lineHeight: 1.6 }}>
        Codes are checked when the customer applies them and again at checkout. On team practice, a code takes money off the first 4-week cycle only. A code that makes something free completes the booking without a card.
      </div>
    </div>
  );
}

const card = { border: '1px solid rgba(0,0,0,.1)', borderRadius: 10, background: '#fff' };
const label = { fontFamily: 'Oswald, sans-serif', fontWeight: 500, fontSize: 13, letterSpacing: '.12em', textTransform: 'uppercase', color: 'rgba(0,0,0,.55)' };
const lab = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, fontWeight: 700, color: 'rgba(0,0,0,.6)' };
const field = { minHeight: 40, padding: '0 12px', borderRadius: 7, border: '1px solid rgba(0,0,0,.18)', fontSize: 14, background: '#fff', boxSizing: 'border-box', fontWeight: 400, color: '#111' };
const btn = { minHeight: 40, padding: '0 16px', borderRadius: 7, border: '1px solid rgba(0,0,0,.18)', background: '#fff', color: '#111', cursor: 'pointer', fontSize: 13, fontWeight: 700 };
const chk = { display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, cursor: 'pointer' };
const box = { width: 18, height: 18, accentColor: RED };
const td = { padding: '10px 12px', verticalAlign: 'top' };
const sub = { fontSize: 12, color: 'rgba(0,0,0,.5)', marginTop: 2 };
const tag = { display: 'inline-block', fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.05em', color: '#8A5A00', marginTop: 3 };
const link = { border: 'none', background: 'none', padding: 0, fontSize: 13, color: 'rgba(0,0,0,.6)', textDecoration: 'underline', cursor: 'pointer' };
