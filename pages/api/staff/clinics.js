// GET  /api/staff/clinics?id=uuid   roster for one clinic (staff)
// POST /api/staff/clinics { action: 'cancel', clinicId }   cancel a clinic and refund everyone (owner/admin)
import { createClient } from '@supabase/supabase-js';
import { supabaseAdmin as admin } from '../../../lib/supabaseAdmin';
import { requireStaff } from '../../../lib/staffAuth';
import { drainNotifications } from '../../../lib/notifications';
import { sendClinicRefunds } from '../../../lib/clinicRefunds';
import { withReporting } from '../../../lib/reportError';

async function handler(req, res) {
  const who = await requireStaff(req, res);
  if (!who) return;

  if (req.method === 'GET') {
    const id = String(req.query.id || '');
    const { data: regs, error } = await admin.from('clinic_registrations')
      .select('id, user_id, participant_name, participant_dob, status, waitlist_position, payment_id, attended, offered_at, created_at')
      .eq('clinic_id', id).order('created_at');
    if (error) return res.status(500).json({ error: error.message });
    const uids = [...new Set((regs || []).map((r) => r.user_id))];
    const pids = (regs || []).map((r) => r.payment_id).filter(Boolean);
    const rids = (regs || []).map((r) => r.id);
    const [{ data: users }, { data: pays }, { data: answers }] = await Promise.all([
      uids.length ? admin.from('users').select('id, first_name, last_name, email, phone').in('id', uids) : { data: [] },
      pids.length ? admin.from('payments').select('id, amount_cents, discount_cents, status, method').in('id', pids) : { data: [] },
      rids.length ? admin.from('clinic_field_responses').select('registration_id, label_snapshot, value').in('registration_id', rids) : { data: [] },
    ]);
    const um = new Map((users || []).map((u) => [u.id, u]));
    const pm = new Map((pays || []).map((p) => [p.id, p]));
    return res.status(200).json({
      roster: (regs || []).map((r) => {
        const u = um.get(r.user_id) || {};
        const p = r.payment_id ? pm.get(r.payment_id) : null;
        return {
          ...r,
          parent: `${u.first_name || ''} ${u.last_name || ''}`.trim() || u.email,
          email: u.email, phone: u.phone,
          paidCents: p?.status === 'succeeded' ? p.amount_cents : 0,
          discountCents: p?.discount_cents || 0,
          answers: (answers || []).filter((a) => a.registration_id === r.id).map((a) => ({ q: a.label_snapshot, a: a.value })),
        };
      }),
    });
  }

  if (req.method === 'POST' && req.body?.action === 'cancel') {
    if (!['admin', 'owner'].includes(who.role)) return res.status(403).json({ error: 'Only an owner or admin can cancel a clinic.' });
    const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const asUser = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false },
    });
    const { data, error } = await asUser.rpc('cancel_clinic', { p_clinic_id: req.body.clinicId, p_reason: 'clinic canceled by The Yard' });
    if (error) return res.status(error.code === '42501' ? 403 : 409).json({ error: error.message });
    const { failed } = await sendClinicRefunds(req.body.clinicId);
    try { await drainNotifications(); } catch (e) { /* the email cron retries */ }
    return res.status(200).json({ ...data, refundsFailed: failed });
  }

  res.status(405).end('Method not allowed');
}

export default withReporting('staff-clinics', handler);
