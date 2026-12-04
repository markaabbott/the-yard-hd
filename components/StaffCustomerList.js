import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabaseClient';

// Customers tab: every account in one list. Filter, sort, type to narrow it,
// download it, and click anyone to open their profile.
const RED = '#BA0C2F';
const FILTERS = [['all', 'Everyone'], ['members', 'Members'], ['upcoming', 'Booked ahead'], ['never', 'Never booked'], ['staff', 'Staff']];
const SORTS = [['name', 'Name'], ['recent', 'Last visit'], ['new', 'Newest'], ['most', 'Most bookings']];
const PAGE = 100;
const nameOf = (c) => `${c.first_name || ''} ${c.last_name || ''}`.trim();

export default function StaffCustomerList({ tz, onOpen, onAdd }) {
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('name');
  const [shown, setShown] = useState(PAGE);

  useEffect(() => {
    supabase.rpc('staff_customer_list').then(({ data, error }) => { if (error) setErr(error.message); else setRows(data || []); });
  }, []);
  useEffect(() => { setShown(PAGE); }, [q, filter, sort]);

  const fmt = (d) => (d ? new Date(d).toLocaleDateString(undefined, { timeZone: tz, month: 'short', day: 'numeric', year: 'numeric' }) : '—');
  const counts = useMemo(() => {
    const r = rows || [];
    return { all: r.length, members: r.filter((c) => c.member_hours != null).length, upcoming: r.filter((c) => c.next_visit).length, never: r.filter((c) => !Number(c.bookings)).length, staff: r.filter((c) => c.role !== 'customer').length };
  }, [rows]);

  const list = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const digits = q.replace(/\D/g, '');
    const out = (rows || []).filter((c) => {
      if (filter === 'members' && c.member_hours == null) return false;
      if (filter === 'upcoming' && !c.next_visit) return false;
      if (filter === 'never' && Number(c.bookings)) return false;
      if (filter === 'staff' && c.role === 'customer') return false;
      if (!words.length) return true;
      const hay = `${nameOf(c)} ${c.email || ''}`.toLowerCase();
      return words.every((w) => hay.includes(w)) || (digits.length >= 3 && (c.phone || '').replace(/\D/g, '').includes(digits));
    });
    const t = (d) => (d ? new Date(d).getTime() : 0);
    const nm = (c) => (c.last_name || c.first_name || c.email || '').toLowerCase() + ' ' + (c.first_name || '').toLowerCase();
    return out.sort(sort === 'recent' ? (a, b) => t(b.last_visit) - t(a.last_visit)
      : sort === 'new' ? (a, b) => t(b.created_at) - t(a.created_at)
      : sort === 'most' ? (a, b) => Number(b.bookings) - Number(a.bookings)
      : (a, b) => (!nameOf(a)) - (!nameOf(b)) || nm(a).localeCompare(nm(b)));
  }, [rows, q, filter, sort]);

  function csv() {
    const head = ['First name', 'Last name', 'Email', 'Phone', 'Bookings', 'Last visit', 'Next visit', 'Member hours left', 'Joined'];
    const body = list.map((c) => [c.first_name, c.last_name, c.email, c.phone, c.bookings, fmt(c.last_visit), fmt(c.next_visit), c.member_hours ?? '', fmt(c.created_at)]);
    const text = [head, ...body].map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
    a.download = 'The Yard customers.csv';
    a.click();
  }

  if (rows === null) return <div style={{ fontSize: 14, color: err ? RED : 'rgba(0,0,0,.4)' }}>{err || 'Loading customers…'}</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Narrow by name, email or phone" aria-label="Filter customers"
          style={{ flex: '1 1 240px', padding: '10px 12px', borderRadius: 8, border: '1px solid rgba(0,0,0,.15)', fontSize: 14 }} />
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13, color: 'rgba(0,0,0,.6)' }}>Sort
          <select value={sort} onChange={(e) => setSort(e.target.value)} style={{ padding: '9px 8px', borderRadius: 7, border: '1px solid rgba(0,0,0,.15)', fontSize: 13.5, background: '#fff' }}>
            {SORTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <button onClick={csv} style={btn}>Download CSV</button>
        {onAdd && <button onClick={onAdd} style={{ ...btn, background: RED, color: '#fff', border: 'none' }}>+ New customer</button>}
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {FILTERS.map(([k, l]) => (
          <button key={k} onClick={() => setFilter(k)} aria-pressed={filter === k} style={{ padding: '6px 12px', borderRadius: 999, fontSize: 12.5, fontWeight: 600, cursor: 'pointer', border: `1px solid ${filter === k ? '#111' : 'rgba(0,0,0,.15)'}`, background: filter === k ? '#111' : '#fff', color: filter === k ? '#fff' : '#111' }}>
            {l} <span style={{ opacity: 0.6, fontWeight: 400 }}>{counts[k]}</span>
          </button>
        ))}
      </div>

      <div style={{ border: '1px solid rgba(0,0,0,.1)', borderRadius: 10, background: '#fff', overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13.5, minWidth: 640 }}>
          <thead>
            <tr>{['Name', 'Contact', 'Bookings', 'Last visit', 'Next visit', 'Member'].map((h) => <th key={h} style={th}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {list.slice(0, shown).map((c) => (
              <tr key={c.id} onClick={() => onOpen(c.id)} tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') onOpen(c.id); }} style={{ cursor: 'pointer', borderTop: '1px solid rgba(0,0,0,.06)' }}
                onMouseEnter={(e) => { e.currentTarget.style.background = '#FAF9F7'; }} onMouseLeave={(e) => { e.currentTarget.style.background = ''; }}>
                <td style={td}>
                  <span style={{ fontWeight: 700 }}>{nameOf(c) || <span style={{ color: 'rgba(0,0,0,.45)', fontWeight: 400 }}>No name yet</span>}</span>
                  {c.role !== 'customer' && <span style={{ marginLeft: 6, fontSize: 10, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', background: '#111', color: '#fff', padding: '2px 6px', borderRadius: 4 }}>{c.role}</span>}
                </td>
                <td style={{ ...td, color: 'rgba(0,0,0,.65)' }}>{c.email}{c.phone ? <div style={{ fontSize: 12.5 }}>{c.phone}</div> : null}</td>
                <td style={td}>{Number(c.bookings) || '—'}</td>
                <td style={td}>{fmt(c.last_visit)}</td>
                <td style={td}>{c.next_visit ? <span style={{ color: '#14783C', fontWeight: 600 }}>{fmt(c.next_visit)}</span> : '—'}</td>
                <td style={td}>{c.member_hours != null ? `${Number(c.member_hours)} hr left` : '—'}</td>
              </tr>
            ))}
            {list.length === 0 && <tr><td colSpan={6} style={{ ...td, color: 'rgba(0,0,0,.5)', padding: '18px 14px' }}>Nobody matches.</td></tr>}
          </tbody>
        </table>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12.5, color: 'rgba(0,0,0,.5)' }}>
        <span>Showing {Math.min(shown, list.length)} of {list.length}</span>
        {list.length > shown && <button onClick={() => setShown((n) => n + PAGE)} style={btn}>Show more</button>}
      </div>
    </div>
  );
}

const th = { textAlign: 'left', padding: '10px 14px', fontSize: 11, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color: 'rgba(0,0,0,.5)', whiteSpace: 'nowrap' };
const td = { padding: '10px 14px', verticalAlign: 'top' };
const btn = { padding: '9px 14px', borderRadius: 7, border: '1px solid rgba(0,0,0,.18)', background: '#fff', color: '#111', fontWeight: 600, fontSize: 13, cursor: 'pointer' };
