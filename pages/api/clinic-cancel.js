// POST /api/clinic-cancel  { registrationId }  (Authorization: Bearer <token>)
// Cancels a clinic registration as the signed-in person: customers get the
// cancellation-policy refund (less the card fee), staff give a full refund.
// The next person on the waitlist is offered the seat.
import { createClient } from '@supabase/supabase-js';
import { supabaseAdmin as admin } from '../../lib/supabaseAdmin';
import { drainNotifications } from '../../lib/notifications';
import { sendClinicRefunds } from '../../lib/clinicRefunds';
import { withReporting } from '../../lib/reportError';

async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end('Method not allowed');
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'not signed in' });
  const { registrationId, reason } = req.body || {};
  if (!registrationId) return res.status(400).json({ error: 'registrationId required' });

  const asUser = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false },
  });
  const { data, error } = await asUser.rpc('cancel_clinic_registration', {
    p_registration_id: registrationId, p_reason: (typeof reason === 'string' && reason.trim().slice(0, 200)) || 'canceled',
  });
  if (error) return res.status(error.code === '42501' ? 403 : error.code === '22023' ? 409 : 500).json({ error: error.message });

  const { data: reg } = await admin.from('clinic_registrations').select('clinic_id').eq('id', registrationId).maybeSingle();
  const { failed } = reg ? await sendClinicRefunds(reg.clinic_id) : { failed: 0 };
  try { await drainNotifications(); } catch (e) { /* the email cron retries */ }
  res.status(200).json({ canceled: true, refundCents: data?.refund_cents || 0, feeCents: data?.fee_cents || 0, refundError: failed ? 'refund_pending' : null });
}

export default withReporting('clinic-cancel', handler);
