import { useState } from 'react';
import { supabase } from '../lib/supabaseClient';

const RED = '#BA0C2F';
const money = (c) => `$${(c / 100).toFixed(c % 100 ? 2 : 0)}`;

// "Have a promo code?" — checks the code against the server before checkout.
// onApply({ code, discountCents }) or onApply(null) when removed.
export default function PromoCodeField({ purpose, grossCents, applied, onApply, disabled }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [checking, setChecking] = useState(false);
  const [err, setErr] = useState(null);

  async function apply() {
    const c = code.trim();
    if (!c) return;
    setChecking(true); setErr(null);
    const { data, error } = await supabase.rpc('preview_discount', { p_code: c, p_purpose: purpose, p_gross_cents: grossCents });
    setChecking(false);
    if (error) { setErr(error.message.charAt(0).toUpperCase() + error.message.slice(1) + '.'); return; }
    onApply({ code: data.code, discountCents: data.discount_cents });
    setOpen(false); setCode('');
  }

  if (applied) {
    return (
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, fontSize: 13.5, padding: '8px 12px', borderRadius: 8, background: '#E8F0EA', color: '#14783C' }}>
        <span>Promo code <strong>{applied.code}</strong> applied: {money(applied.discountCents)} off</span>
        {!disabled && <button onClick={() => onApply(null)} style={{ border: 'none', background: 'none', padding: 0, fontSize: 13, color: 'rgba(0,0,0,.55)', textDecoration: 'underline', cursor: 'pointer' }}>Remove</button>}
      </div>
    );
  }
  if (!open) {
    return (
      <button onClick={() => setOpen(true)} disabled={disabled} style={{ alignSelf: 'flex-start', border: 'none', background: 'none', padding: 0, fontSize: 13.5, color: RED, fontWeight: 700, cursor: 'pointer' }}>
        Have a promo code?
      </button>
    );
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', gap: 8 }}>
        <input autoFocus value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} onKeyDown={(e) => { if (e.key === 'Enter') apply(); }}
          placeholder="Promo code" aria-label="Promo code" maxLength={40} autoCapitalize="characters" autoComplete="off"
          style={{ flex: 1, minWidth: 0, padding: '9px 11px', borderRadius: 7, border: `1px solid ${err ? RED : 'rgba(0,0,0,.15)'}`, fontSize: 14, letterSpacing: '.04em' }} />
        <button onClick={apply} disabled={!code.trim() || checking} style={{ padding: '9px 14px', borderRadius: 7, border: '1px solid rgba(0,0,0,.18)', background: '#fff', fontWeight: 700, fontSize: 13, cursor: 'pointer', opacity: code.trim() && !checking ? 1 : 0.55 }}>
          {checking ? 'Checking…' : 'Apply'}
        </button>
        <button onClick={() => { setOpen(false); setErr(null); setCode(''); }} aria-label="Cancel promo code" style={{ border: 'none', background: 'none', fontSize: 18, color: 'rgba(0,0,0,.4)', cursor: 'pointer' }}>×</button>
      </div>
      {err && <div style={{ fontSize: 12.5, color: RED }}>{err}</div>}
    </div>
  );
}
