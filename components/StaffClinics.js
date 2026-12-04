import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { authFetch } from '../lib/authFetch';
import { team } from '../lib/staffApi';
import { zonedTimeToUtc, localParts, todayYmd } from '../lib/facilityTime';

// Clinics tab. Everyone on staff sees clinics and rosters; owners and admins
// create, schedule, publish and cancel them. Publishing puts every session on
// the schedule (those cages are blocked for the session).
const RED = '#BA0C2F';
const money = (c) => `$${(c / 100).toFixed(c % 100 ? 2 : 0)}`;
const STATUS = { draft: ['Draft', '#F2F0ED', 'rgba(0,0,0,.6)'], published: ['Open', '#E8F0EA', '#14783C'], closed: ['Registration closed', '#FFF4DE', '#8A5A00'], canceled: ['Canceled', '#FBEDEF', RED] };
const REG = { confirmed: 'Paid', pending_payment: 'Payment due', waitlisted: 'Waitlist', canceled: 'Canceled', refunded: 'Refunded' };
const blankClinic = { title: '', description: '', level: '', price: '', capacity: '', age_min: '', age_max: '', closes: '', coach_id: '', fields: [] };

async function api(url, opts) {
  const r = await authFetch(url, opts);
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(b.error || 'Something went wrong. Try again.');
  return b;
}

export default function StaffClinics({ tz, cages, isAdmin }) {
  const [clinics, setClinics] = useState(null);
  const [counts, setCounts] = useState({});
  const [openId, setOpenId] = useState(null);
  const [form, setForm] = useState(null);   // blankClinic or an existing clinic being edited
  const [coaches, setCoaches] = useState([]);
  const [err, setErr] = useState(null);
  const [showPast, setShowPast] = useState(false);

  const load = useCallback(async () => {
    const [{ data, error }, { data: regs }] = await Promise.all([
      supabase.from('clinics').select('*, clinic_sessions(id, starts_at, ends_at, cage_ids, canceled_at, group_id), clinic_fields(id, label, help_text, required, sort_order)').order('created_at', { ascending: false }),
      supabase.from('clinic_registrations').select('clinic_id, status'),
    ]);
    if (error) { setErr(error.message); return; }
    const n = {};
    for (const r of regs || []) {
      n[r.clinic_id] ||= { taken: 0, waitlist: 0 };
      if (r.status === 'confirmed' || r.status === 'pending_payment') n[r.clinic_id].taken += 1;
      if (r.status === 'waitlisted') n[r.clinic_id].waitlist += 1;
    }
    setCounts(n);
    setClinics((data || []).map((c) => ({
      ...c,
      sessions: (c.clinic_sessions || []).filter((s) => !s.canceled_at).sort((a, b) => a.starts_at.localeCompare(b.starts_at)),
      fields: (c.clinic_fields || []).sort((a, b) => a.sort_order - b.sort_order),
    })));
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (isAdmin) team.list().then((t) => setCoaches(t.members || [])).catch(() => {}); }, [isAdmin]);

  const fmtDay = (d) => new Date(d).toLocaleDateString(undefined, { timeZone: tz, weekday: 'short', month: 'short', day: 'numeric' });
  const fmtTime = (d) => new Date(d).toLocaleTimeString([], { timeZone: tz, hour: 'numeric', minute: '2-digit' });

  if (clinics === null) return <div style={{ fontSize: 14, color: 'rgba(0,0,0,.4)' }}>{err || 'Loading clinics…'}</div>;
  const open = clinics.find((c) => c.id === openId);
  const now = Date.now();
  const isPast = (c) => c.status === 'canceled' || (c.sessions.length > 0 && new Date(c.sessions[c.sessions.length - 1].ends_at).getTime() < now);
  const shown = clinics.filter((c) => showPast || !isPast(c));

  if (open) return <ClinicDetail key={open.id} clinic={open} counts={counts[open.id] || { taken: 0, waitlist: 0 }} tz={tz} cages={cages} isAdmin={isAdmin}
    fmtDay={fmtDay} fmtTime={fmtTime} onBack={() => setOpenId(null)} onEdit={() => setForm(open)} onChanged={load}
    form={form} coaches={coaches} onFormClose={() => setForm(null)} />;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, color: 'rgba(0,0,0,.65)', cursor: 'pointer' }}>
          <input type="checkbox" checked={showPast} onChange={(e) => setShowPast(e.target.checked)} /> Show past and canceled
        </label>
        {isAdmin && <button onClick={() => setForm(blankClinic)} style={redBtn}>+ New clinic</button>}
      </div>
      {err && <div style={{ fontSize: 13, color: RED }}>{err}</div>}
      {shown.length === 0 ? (
        <div style={{ fontSize: 14, color: 'rgba(0,0,0,.55)', padding: '20px 0' }}>
          No clinics yet. {isAdmin ? 'Create one, add its sessions, then publish it so customers can sign up under the Clinics tab.' : 'An owner or admin can create them.'}
        </div>
      ) : (
        <div style={{ border: '1px solid rgba(0,0,0,.1)', borderRadius: 10, background: '#fff', overflow: 'hidden' }}>
          {shown.map((c, i) => {
            const st = STATUS[c.status]; const n = counts[c.id] || { taken: 0, waitlist: 0 };
            return (
              <button key={c.id} onClick={() => setOpenId(c.id)} style={{ display: 'flex', width: '100%', textAlign: 'left', gap: 12, alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', padding: '13px 16px', border: 'none', borderTop: i ? '1px solid rgba(0,0,0,.07)' : 'none', background: '#fff', cursor: 'pointer' }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{c.title}
                    <span style={{ ...pill, background: st[1], color: st[2] }}>{st[0]}</span>
                  </div>
                  <div style={{ fontSize: 12.5, color: 'rgba(0,0,0,.55)' }}>
                    {c.sessions.length ? `${fmtDay(c.sessions[0].starts_at)}${c.sessions.length > 1 ? ` – ${fmtDay(c.sessions[c.sessions.length - 1].starts_at)}` : ''} · ${c.sessions.length} session${c.sessions.length === 1 ? '' : 's'}` : 'No sessions yet'} · {money(c.price_cents)}
                  </div>
                </div>
                <div style={{ fontSize: 13, fontWeight: 700 }}>{n.taken}/{c.capacity}{n.waitlist ? <span style={{ fontWeight: 400, color: '#8A5A00' }}> · {n.waitlist} waiting</span> : null}</div>
              </button>
            );
          })}
        </div>
      )}
      {form && !open && <ClinicForm tz={tz} initial={form} coaches={coaches} onClose={() => setForm(null)} onSaved={(id) => { setForm(null); load().then(() => setOpenId(id)); }} />}
    </div>
  );
}

function ClinicDetail({ clinic: c, counts, tz, cages, isAdmin, fmtDay, fmtTime, onBack, onEdit, onChanged, form, coaches, onFormClose }) {
  const [roster, setRoster] = useState(null);
  const [err, setErr] = useState(null);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(null);   // 'clinic' | session id | registration id
  const [addOpen, setAddOpen] = useState(c.sessions.length === 0 && c.status !== 'canceled');

  const loadRoster = useCallback(async () => {
    try { setRoster((await api(`/api/staff/clinics?id=${c.id}`)).roster); } catch (e) { setErr(e.message); }
  }, [c.id]);
  useEffect(() => { loadRoster(); }, [loadRoster]);

  async function run(fn, done) {
    setBusy(true); setErr(null); setMsg(null); setConfirm(null);
    try { const out = await fn(); if (done) setMsg(typeof done === 'function' ? done(out) : done); await onChanged(); await loadRoster(); }
    catch (e) { setErr(e.message.charAt(0).toUpperCase() + e.message.slice(1)); }
    setBusy(false);
  }
  const rpc = async (name, args) => { const { data, error } = await supabase.rpc(name, args); if (error) throw error; return data; };
  const setStatus = (status) => run(async () => { const { error } = await supabase.from('clinics').update({ status, updated_at: new Date().toISOString() }).eq('id', c.id); if (error) throw error; },
    status === 'closed' ? 'Registration is closed. The sessions stay on the schedule.' : 'Registration is open again.');

  async function attended(r, v) {
    setRoster((x) => x.map((y) => (y.id === r.id ? { ...y, attended: v } : y)));
    const { error } = await supabase.from('clinic_registrations').update({ attended: v }).eq('id', r.id);
    if (error) { setErr(error.message); loadRoster(); }
  }

  function csv() {
    const qs = [...new Set((roster || []).flatMap((r) => r.answers.map((a) => a.q)))];
    const rows = [['Player', 'Status', 'Parent', 'Email', 'Phone', 'Paid', 'Signed up', ...qs]];
    for (const r of roster || []) {
      if (r.status === 'canceled' || r.status === 'refunded') continue;
      const ans = Object.fromEntries(r.answers.map((a) => [a.q, typeof a.a === 'string' ? a.a : JSON.stringify(a.a)]));
      rows.push([r.participant_name, REG[r.status], r.parent, r.email, r.phone || '', (r.paidCents / 100).toFixed(2), new Date(r.created_at).toLocaleDateString(), ...qs.map((q) => ans[q] || '')]);
    }
    const text = rows.map((row) => row.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
    a.download = `${c.title.replace(/[^\w -]/g, '')} roster.csv`;
    a.click();
  }

  const st = STATUS[c.status];
  const active = (roster || []).filter((r) => ['confirmed', 'pending_payment', 'waitlisted'].includes(r.status));
  const gone = (roster || []).filter((r) => !['confirmed', 'pending_payment', 'waitlisted'].includes(r.status));
  const cageName = (ids) => (ids.length >= cages.length ? 'All cages' : ids.map((id) => cages.find((x) => x.id === id)?.name || 'Cage').join(', '));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <button onClick={onBack} style={{ ...linkBtn, alignSelf: 'flex-start' }}>‹ All clinics</button>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
        <div>
          <div style={{ fontFamily: 'Oswald, sans-serif', fontWeight: 500, fontSize: 24, textTransform: 'uppercase' }}>{c.title}<span style={{ ...pill, background: st[1], color: st[2], verticalAlign: 'middle' }}>{st[0]}</span></div>
          <div style={{ fontSize: 13, color: 'rgba(0,0,0,.6)' }}>
            {money(c.price_cents)} · {counts.taken}/{c.capacity} signed up{counts.waitlist ? ` · ${counts.waitlist} on the waitlist` : ''}
            {c.age_min || c.age_max ? ` · Ages ${c.age_min ?? ''}${c.age_max ? `–${c.age_max}` : '+'}` : ''}
            {c.registration_closes_at ? ` · Sign-ups close ${fmtDay(c.registration_closes_at)}` : ''}
          </div>
        </div>
        {isAdmin && c.status !== 'canceled' && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button onClick={onEdit} disabled={busy} style={plainBtn}>Edit details</button>
            {c.status === 'draft' && <button onClick={() => {
              if (!c.sessions.length) { setMsg(null); setAddOpen(true); setErr('Add at least one session (day and time) below, then click Publish.'); return; }
              run(() => rpc('publish_clinic', { p_clinic_id: c.id }), (o) => `Published. ${o.placed} session${o.placed === 1 ? ' is' : 's are'} on the schedule, and customers can sign up under Clinics.`);
            }} disabled={busy} style={{ ...redBtn, opacity: busy ? 0.6 : 1 }}>{busy ? 'Publishing…' : 'Publish'}</button>}
            {c.status === 'published' && <button onClick={() => setStatus('closed')} disabled={busy} style={plainBtn}>Close registration</button>}
            {c.status === 'closed' && <button onClick={() => setStatus('published')} disabled={busy} style={plainBtn}>Reopen registration</button>}
            {confirm === 'clinic'
              ? <span style={{ fontSize: 13, display: 'flex', gap: 8, alignItems: 'center' }}>Cancel the clinic and refund everyone in full?
                  <button onClick={() => run(() => api('/api/staff/clinics', { method: 'POST', body: JSON.stringify({ action: 'cancel', clinicId: c.id }) }), (o) => `Clinic canceled. Everyone was emailed${o.refundsFailed ? `; ${o.refundsFailed} refund(s) failed. Check Stripe` : ' and refunded'}.`)} style={{ ...linkBtn, color: RED, fontWeight: 700 }}>Yes, cancel it</button>
                  <button onClick={() => setConfirm(null)} style={linkBtn}>No</button></span>
              : <button onClick={() => setConfirm('clinic')} disabled={busy} style={{ ...plainBtn, color: RED }}>Cancel clinic</button>}
          </div>
        )}
      </div>
      {msg && <div style={{ fontSize: 13.5, padding: '10px 12px', borderRadius: 8, background: '#E8F0EA' }}>{msg}</div>}
      {err && <div style={{ fontSize: 13.5, color: RED }}>{err}</div>}
      {c.status === 'draft' && <div style={{ fontSize: 13, padding: '10px 12px', borderRadius: 8, background: '#F2F0ED' }}>Draft: customers can't see it yet. Add the sessions, then Publish. Publishing blocks those cages on the schedule.</div>}

      <div style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={head}>Sessions</div>
          {isAdmin && c.status !== 'canceled' && <button onClick={() => setAddOpen((v) => !v)} style={addOpen ? linkBtn : { ...plainBtn, padding: '6px 12px' }}>{addOpen ? 'Done adding' : '+ Add session'}</button>}
        </div>
        {isAdmin && addOpen && <AddSession tz={tz} cages={cages} last={c.sessions[c.sessions.length - 1]} busy={busy}
          onAdd={(starts, ends, cageIds) => run(() => rpc('add_clinic_session', { p_clinic_id: c.id, p_starts_at: starts.toISOString(), p_ends_at: ends.toISOString(), p_cage_ids: cageIds }),
            c.status === 'draft' ? 'Session added.' : 'Session added and put on the schedule.')} />}
        {c.sessions.length === 0 && <div style={{ fontSize: 13, color: 'rgba(0,0,0,.5)', padding: '6px 0' }}>No sessions yet.</div>}
        {c.sessions.map((s) => (
          <div key={s.id} style={row}>
            <div style={{ fontSize: 14 }}><strong>{fmtDay(s.starts_at)}</strong>, {fmtTime(s.starts_at)} – {fmtTime(s.ends_at)} <span style={{ color: 'rgba(0,0,0,.5)', fontSize: 12.5 }}>· {cageName(s.cage_ids)}{s.group_id ? '' : ' · not on the schedule yet'}</span></div>
            {isAdmin && c.status !== 'canceled' && (confirm === s.id
              ? <span style={{ fontSize: 13 }}>Remove this session? <button onClick={() => run(() => rpc('cancel_clinic_session', { p_session_id: s.id }), 'Session removed. Its cages are open again.')} style={{ ...linkBtn, color: RED }}>Yes</button> · <button onClick={() => setConfirm(null)} style={linkBtn}>No</button></span>
              : <button onClick={() => setConfirm(s.id)} style={linkBtn}>Remove</button>)}
          </div>
        ))}
      </div>

      <div style={card}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={head}>Roster</div>
          {active.length > 0 && <button onClick={csv} style={linkBtn}>Download CSV</button>}
        </div>
        {roster === null ? <div style={{ fontSize: 13, color: 'rgba(0,0,0,.4)' }}>Loading…</div>
          : active.length === 0 ? <div style={{ fontSize: 13, color: 'rgba(0,0,0,.5)', padding: '6px 0' }}>Nobody has signed up yet.</div>
          : active.sort((a, b) => (a.status === 'waitlisted') - (b.status === 'waitlisted') || (a.waitlist_position || 0) - (b.waitlist_position || 0)).map((r) => (
            <div key={r.id} style={{ ...row, alignItems: 'flex-start' }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 14.5, fontWeight: 700 }}>{r.participant_name}
                  <span style={{ ...pill, background: r.status === 'confirmed' ? '#E8F0EA' : r.status === 'waitlisted' ? '#F2F0ED' : '#FFF4DE', color: r.status === 'confirmed' ? '#14783C' : r.status === 'waitlisted' ? 'rgba(0,0,0,.6)' : '#8A5A00' }}>
                    {r.status === 'waitlisted' ? `Waitlist #${r.waitlist_position}` : r.status === 'pending_payment' && r.offered_at ? 'Spot offered' : REG[r.status]}
                  </span>
                </div>
                <div style={{ fontSize: 12.5, color: 'rgba(0,0,0,.6)' }}>{r.parent} · {r.email}{r.phone ? ` · ${r.phone}` : ''}{r.paidCents ? ` · paid ${money(r.paidCents)}` : ''}{r.discountCents ? ` (promo −${money(r.discountCents)})` : ''}</div>
                {r.answers.length > 0 && <div style={{ fontSize: 12.5, marginTop: 3 }}>{r.answers.map((a) => <div key={a.q}><span style={{ color: 'rgba(0,0,0,.5)' }}>{a.q}:</span> {typeof a.a === 'string' ? a.a : JSON.stringify(a.a)}</div>)}</div>}
              </div>
              <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexShrink: 0 }}>
                {r.status === 'confirmed' && <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13, cursor: 'pointer' }}><input type="checkbox" checked={!!r.attended} onChange={(e) => attended(r, e.target.checked)} /> Here</label>}
                {confirm === r.id
                  ? <span style={{ fontSize: 13 }}>{r.paidCents ? `Refund ${money(r.paidCents)}?` : 'Remove?'} <button onClick={() => run(() => api('/api/clinic-cancel', { method: 'POST', body: JSON.stringify({ registrationId: r.id, reason: 'canceled by staff' }) }), (o) => `${r.participant_name} is off the roster${o.refundCents ? `, ${money(o.refundCents)} refunded` : ''}.`)} style={{ ...linkBtn, color: RED }}>Yes</button> · <button onClick={() => setConfirm(null)} style={linkBtn}>No</button></span>
                  : <button onClick={() => setConfirm(r.id)} disabled={busy} style={linkBtn}>Cancel</button>}
              </div>
            </div>
          ))}
        {gone.length > 0 && <div style={{ fontSize: 12.5, color: 'rgba(0,0,0,.45)', marginTop: 8 }}>Canceled: {gone.map((r) => r.participant_name).join(', ')}</div>}
      </div>

      {form && <ClinicForm tz={tz} initial={form} coaches={coaches} onClose={onFormClose} onSaved={() => { onFormClose(); onChanged(); }} />}
    </div>
  );
}

function AddSession({ tz, cages, last, busy, onAdd }) {
  const lp = last ? localParts(new Date(last.starts_at), tz) : null;
  const le = last ? localParts(new Date(last.ends_at), tz) : null;
  const next = lp ? (() => { const d = new Date(`${lp.ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 7); return d.toISOString().slice(0, 10); })() : todayYmd(tz);
  const [day, setDay] = useState(next);
  const [start, setStart] = useState(lp?.hm || '16:00');
  const [end, setEnd] = useState(le?.hm || '17:30');
  const [ids, setIds] = useState(last ? last.cage_ids : cages.map((c) => c.id));
  const hm = (v) => v.split(':').map(Number);
  const ok = day && start && end && end > start && ids.length > 0 && !busy;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end', padding: '10px 12px', margin: '6px 0 8px', background: '#F7F6F4', borderRadius: 8 }}>
      <label style={lab}>Day<input type="date" value={day} onChange={(e) => setDay(e.target.value)} style={field} /></label>
      <label style={lab}>Starts<input type="time" step="900" value={start} onChange={(e) => setStart(e.target.value)} style={field} /></label>
      <label style={lab}>Ends<input type="time" step="900" value={end} onChange={(e) => setEnd(e.target.value)} style={field} /></label>
      <div style={{ ...lab, gap: 4 }}>Cages
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', textTransform: 'none', letterSpacing: 0, fontWeight: 400, fontSize: 13, color: '#111' }}>
          {cages.map((cg) => <label key={cg.id} style={{ display: 'flex', gap: 4, alignItems: 'center' }}><input type="checkbox" checked={ids.includes(cg.id)} onChange={(e) => setIds((x) => (e.target.checked ? [...x, cg.id] : x.filter((i) => i !== cg.id)))} />{cg.name}</label>)}
        </div>
      </div>
      <button disabled={!ok} onClick={() => onAdd(zonedTimeToUtc(day, ...hm(start), tz), zonedTimeToUtc(day, ...hm(end), tz), ids.length === cages.length ? null : ids)} style={{ ...redBtn, opacity: ok ? 1 : 0.5 }}>Add</button>
    </div>
  );
}

function ClinicForm({ tz, initial, coaches, onClose, onSaved }) {
  const editing = !!initial.id;
  const [f, setF] = useState(() => editing ? {
    title: initial.title, description: initial.description || '', level: initial.level || '', price: String(initial.price_cents / 100), capacity: String(initial.capacity),
    age_min: initial.age_min ?? '', age_max: initial.age_max ?? '', closes: initial.registration_closes_at ? localParts(new Date(initial.registration_closes_at), tz).ymd : '', coach_id: initial.coach_id || '',
    fields: initial.fields.map((x) => ({ id: x.id, label: x.label, help: x.help_text || '', required: x.required })),
  } : { ...initial });
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const price = Math.round(Number(f.price) * 100);
  const cap = parseInt(f.capacity, 10);
  const ok = f.title.trim() && Number.isFinite(price) && f.price !== '' && price >= 0 && cap > 0 && !busy;

  async function save() {
    setBusy(true); setErr(null);
    const row = {
      title: f.title.trim(), description: f.description.trim() || null, level: f.level.trim() || null,
      price_cents: price, capacity: cap, age_min: f.age_min === '' ? null : parseInt(f.age_min, 10), age_max: f.age_max === '' ? null : parseInt(f.age_max, 10),
      registration_closes_at: f.closes ? zonedTimeToUtc(f.closes, 23, 59, tz).toISOString() : null, coach_id: f.coach_id || null,
    };
    try {
      let id = initial.id;
      if (editing) {
        const { error } = await supabase.from('clinics').update({ ...row, updated_at: new Date().toISOString() }).eq('id', id); if (error) throw error;
      } else {
        const { data: { user } } = await supabase.auth.getUser();
        const { data, error } = await supabase.from('clinics').insert({ ...row, status: 'draft', created_by: user?.id }).select('id').single(); if (error) throw error;
        id = data.id;
      }
      const keep = f.fields.filter((x) => x.label.trim());
      const removed = (initial.fields || []).filter((x) => !keep.some((k) => k.id === x.id)).map((x) => x.id);
      if (removed.length) { const { error } = await supabase.from('clinic_fields').delete().in('id', removed); if (error) throw error; }
      for (const [i, q] of keep.entries()) {
        const data = { clinic_id: id, label: q.label.trim(), help_text: q.help.trim() || null, required: !!q.required, sort_order: i };
        const { error } = q.id ? await supabase.from('clinic_fields').update(data).eq('id', q.id) : await supabase.from('clinic_fields').insert(data);
        if (error) throw error;
      }
      onSaved(id);
    } catch (e) {
      setBusy(false);
      setErr(/clinic_ages/.test(e.message) ? 'The oldest age has to be at least the youngest.' : e.message);
    }
  }

  return (
    <div onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }} style={{ position: 'fixed', inset: 0, zIndex: 40, background: 'rgba(0,0,0,.45)', overflowY: 'auto' }}>
      <div style={{ minHeight: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px 16px' }}>
        <div role="dialog" aria-label="Clinic details" style={{ background: '#fff', borderRadius: 12, width: '100%', maxWidth: 560, padding: '22px 24px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ fontFamily: 'Oswald, sans-serif', fontWeight: 500, fontSize: 20, textTransform: 'uppercase' }}>{editing ? 'Edit clinic' : 'New clinic'}</div>
          <label style={lab}>Name<input value={f.title} onChange={set('title')} placeholder="Winter Hitting Camp" maxLength={80} style={field} /></label>
          <label style={lab}>Description<textarea value={f.description} onChange={set('description')} rows={4} placeholder="What players will work on, what to bring." style={{ ...field, resize: 'vertical' }} /></label>
          <div style={grid}>
            <label style={lab}>Price ($)<input inputMode="decimal" value={f.price} onChange={set('price')} placeholder="150" style={field} /></label>
            <label style={lab}>Spots<input inputMode="numeric" value={f.capacity} onChange={set('capacity')} placeholder="12" style={field} /></label>
            <label style={lab}>Youngest age<input inputMode="numeric" value={f.age_min} onChange={set('age_min')} placeholder="Any" style={field} /></label>
            <label style={lab}>Oldest age<input inputMode="numeric" value={f.age_max} onChange={set('age_max')} placeholder="Any" style={field} /></label>
            <label style={lab}>Level<input value={f.level} onChange={set('level')} placeholder="Beginner, 10U…" maxLength={40} style={field} /></label>
            <label style={lab}>Sign-ups close<input type="date" value={f.closes} onChange={set('closes')} style={field} /></label>
          </div>
          <label style={lab}>Coach
            <select value={f.coach_id} onChange={set('coach_id')} style={field}>
              <option value="">None listed</option>
              {coaches.map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}
            </select>
          </label>
          <div style={lab}>Questions for parents (optional)
            {f.fields.map((q, i) => (
              <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center', textTransform: 'none', letterSpacing: 0, fontWeight: 400 }}>
                <input value={q.label} onChange={(e) => setF((x) => ({ ...x, fields: x.fields.map((y, j) => (j === i ? { ...y, label: e.target.value } : y)) }))} placeholder="T-shirt size" maxLength={120} style={{ ...field, flex: 1 }} />
                <label style={{ display: 'flex', gap: 4, fontSize: 13, color: '#111', whiteSpace: 'nowrap' }}><input type="checkbox" checked={q.required} onChange={(e) => setF((x) => ({ ...x, fields: x.fields.map((y, j) => (j === i ? { ...y, required: e.target.checked } : y)) }))} />Required</label>
                <button onClick={() => setF((x) => ({ ...x, fields: x.fields.filter((_, j) => j !== i) }))} aria-label="Remove question" style={{ ...linkBtn, fontSize: 18, textDecoration: 'none' }}>×</button>
              </div>
            ))}
            <button onClick={() => setF((x) => ({ ...x, fields: [...x.fields, { label: '', help: '', required: false }] }))} style={{ ...linkBtn, alignSelf: 'flex-start', textTransform: 'none', letterSpacing: 0 }}>+ Add a question</button>
          </div>
          {err && <div style={{ fontSize: 13, color: RED }}>{err}</div>}
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
            <button onClick={onClose} disabled={busy} style={plainBtn}>Cancel</button>
            <button onClick={save} disabled={!ok} style={{ ...redBtn, opacity: ok ? 1 : 0.5 }}>{busy ? 'Saving…' : editing ? 'Save' : 'Create draft'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

const pill = { marginLeft: 8, padding: '2px 8px', borderRadius: 999, fontSize: 10.5, fontWeight: 700, letterSpacing: '.05em', textTransform: 'uppercase' };
const card = { background: '#fff', border: '1px solid rgba(0,0,0,.1)', borderRadius: 10, padding: '14px 16px' };
const head = { fontFamily: 'Oswald, sans-serif', fontWeight: 500, fontSize: 13, letterSpacing: '.12em', textTransform: 'uppercase', color: RED };
const row = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', padding: '10px 0', borderTop: '1px solid rgba(0,0,0,.06)' };
const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 };
const lab = { display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.04em', color: 'rgba(0,0,0,.6)' };
const field = { padding: '9px 10px', borderRadius: 7, border: '1px solid rgba(0,0,0,.15)', fontSize: 14, fontWeight: 400, textTransform: 'none', letterSpacing: 0, color: '#111', background: '#fff', fontFamily: 'inherit' };
const redBtn = { padding: '9px 16px', borderRadius: 7, border: 'none', background: RED, color: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer' };
const plainBtn = { padding: '9px 14px', borderRadius: 7, border: '1px solid rgba(0,0,0,.18)', background: '#fff', color: '#111', fontWeight: 600, fontSize: 13, cursor: 'pointer' };
const linkBtn = { border: 'none', background: 'none', padding: 0, fontSize: 13, color: 'rgba(0,0,0,.6)', textDecoration: 'underline', cursor: 'pointer' };
