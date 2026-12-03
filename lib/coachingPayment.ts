import { notifyCoachingPayment } from "@/lib/coachingNotification";
import { paymentConfiguration } from "@/lib/paymentConfig";
export const COACHING_TYPE = "Coaching registration";
export const COACHING_AMOUNT = 5000;
export function coachingRecord(row: any) {
  if (row?.enquiry_type !== COACHING_TYPE) throw new Error("Not a coaching registration");
  const value = JSON.parse(row.message);
  if (value.version !== 1 || value.amount_cents !== COACHING_AMOUNT || value.sessions !== 10) throw new Error("Invalid coaching registration");
  return value;
}
export async function confirmCoachingPayment(s: any, session: any) {
  const { data: row, error } = await s.from("contact_enquiries").select("*").eq("id", session.metadata?.coaching_id).eq("enquiry_type", COACHING_TYPE).single();
  if (error) throw error;
  const booking = coachingRecord(row), config = paymentConfiguration();
  if (booking.deleted_at) throw new Error("Deleted registration requires administrator review");
  if (session.metadata?.type !== "coaching" || session.mode !== "payment" || session.status !== "complete" || session.payment_status !== "paid" || session.currency !== "nzd" || session.amount_total !== COACHING_AMOUNT || booking.method !== "stripe" || (booking.session_id && booking.session_id !== session.id)) throw new Error("Coaching payment mismatch");
  if (((config.production || config.mode === "live") && !session.livemode) || (config.mode === "test" && session.livemode)) throw new Error("Payment mode mismatch");
  if (booking.status === "paid") return notifyCoachingPayment(s, row);
  const update = await s.from("contact_enquiries").update({ message: JSON.stringify({ ...booking, status: "paid", ...(booking.withdrawn_at ? {refund_status:"pending"} : {}), session_id: session.id, payment_intent: session.payment_intent, confirmed_at: new Date().toISOString() }), updated_at: new Date().toISOString() }).eq("id", row.id).eq("message", row.message).select("id").maybeSingle();
  if (update.error) throw update.error;
  if (!update.data) { const fresh = await s.from("contact_enquiries").select("*").eq("id", row.id).single(); if (fresh.error || coachingRecord(fresh.data).status !== "paid") throw new Error("Payment update needs retry"); }
  const latest = await s.from("contact_enquiries").select("*").eq("id",row.id).single();
  if (latest.error) throw latest.error;
  return notifyCoachingPayment(s,latest.data);
}
