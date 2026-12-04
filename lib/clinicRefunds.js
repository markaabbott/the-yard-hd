// Server-only. The database records clinic refunds; this sends card refunds
// through Stripe for any clinic refund row that hasn't gone out yet.
import Stripe from 'stripe';
import { supabaseAdmin as admin } from './supabaseAdmin';
import { reportError } from './reportError';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, { apiVersion: '2024-06-20' });

export async function sendClinicRefunds(clinicId) {
  const { data: rows } = await admin.from('payments')
    .select('id, amount_cents, parent_payment_id, memo')
    .eq('clinic_id', clinicId).eq('entry_type', 'refund').eq('status', 'succeeded').is('stripe_refund_id', null);
  let failed = 0;
  for (const r of rows || []) {
    const { data: charge } = await admin.from('payments').select('method, stripe_payment_intent_id').eq('id', r.parent_payment_id).maybeSingle();
    if (charge?.method !== 'card' || !charge.stripe_payment_intent_id || charge.stripe_payment_intent_id.startsWith('free_')) continue;
    try {
      const refund = await stripe.refunds.create(
        { payment_intent: charge.stripe_payment_intent_id, amount: -r.amount_cents, reason: 'requested_by_customer', metadata: { clinic_id: clinicId } },
        { idempotencyKey: `clinic-refund:${r.id}` });
      await admin.from('payments').update({ stripe_refund_id: refund.id }).eq('id', r.id);
    } catch (e) {
      failed += 1;
      await reportError(e, { where: 'clinic refund', extra: { clinicId, paymentId: r.id } });
      await admin.from('payments').update({ status: 'failed', memo: `${r.memo || ''} · STRIPE REFUND FAILED: ${e.message}` }).eq('id', r.id);
    }
  }
  return { failed };
}
