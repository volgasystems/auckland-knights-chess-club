import { validateCoachingFields, normalizeNZPhone } from "@/lib/coachingValidation";
import { NextResponse } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { getStripe } from "@/lib/stripe";
import { assertPaymentReady, paymentConfiguration } from "@/lib/paymentConfig";
import { COACHING_TYPE, COACHING_AMOUNT, coachingRecord } from "@/lib/coachingPayment";
export async function POST(req: Request) {
  try {
    if (req.headers.get("origin") !== new URL(req.url).origin) return NextResponse.json({error:"Invalid request origin"},{status:403});
    const input = await req.json();
    if (!input || typeof input !== "object" || Array.isArray(input)) return NextResponse.json({error:"Invalid registration."},{status:400});
    const validated = validateCoachingFields(input);
    if (Object.keys(validated.errors).length) return NextResponse.json({error:"Please correct the highlighted fields.",fields:validated.errors},{status:400});
    const body = {...input,...validated.values};
    if (typeof body.id !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(body.id)) return NextResponse.json({error:"Reload the page and try again."},{status:400});
    const s = createSupabaseServiceClient();
    let account: any = null;
    if (body.method === "stripe") assertPaymentReady();
    else {
      const result = await s.from("payment_accounts").select("*").eq("is_active",true);
      if (result.error) throw result.error;
      const rows = result.data || [], coaching = rows.filter((r:any) => /coach/i.test(r.purpose || ""));
      const defaults = rows.filter((r:any) => r.use_for_membership === true);
      account = coaching.length === 1 ? coaching[0] : coaching.length === 0 && defaults.length === 1 ? defaults[0] : rows.length === 1 ? rows[0] : null;
      if (!account?.account_number || !(account.name || account.account_name)) return NextResponse.json({error:"Please contact akcc.nzchess@gmail.com for the coaching bank account, or choose card payment."},{status:503});
    }
    const reference = body.player.trim();
    const details = {version:1, sessions:10, amount_cents:COACHING_AMOUNT, group:body.group, method:body.method, status:"pending_payment", reference, particulars:body.group, bank:account ? {name:account.name || account.account_name, account_number:account.account_number} : null};
    const saved = await s.from("contact_enquiries").insert({id:body.id, full_name:body.player.trim(), email:body.email.trim().toLowerCase(), phone:body.phone.trim(), enquiry_type:COACHING_TYPE, subject:`10 coaching sessions — ${body.group} — NZ$50`, message:JSON.stringify(details)}).select("*").single();
    let row = saved.data;
    if (saved.error?.code === "23505") {
      const prior = await s.from("contact_enquiries").select("*").eq("id",body.id).eq("enquiry_type",COACHING_TYPE).single();
      if (prior.error) throw prior.error;
      row = prior.data;
      const b = coachingRecord(row);
      if (b.deleted_at || b.withdrawn_at) return NextResponse.json({error:"This registration is no longer active. Contact the club before paying."},{status:409});
      if (row.email !== body.email.trim().toLowerCase() || row.full_name !== body.player.trim() || (normalizeNZPhone(row.phone) || row.phone) !== body.phone.trim() || b.group !== body.group || b.method !== body.method) return NextResponse.json({error:"This registration already exists with different details. Reload to start a new registration."},{status:409});
      if (b.status === "paid") return NextResponse.json({error:"This package is already paid. Please do not pay again."},{status:409});
    } else if (saved.error) throw saved.error;
    const booking = coachingRecord(row);
    if (booking.method === "bank_transfer") {
      const updatedBooking = {...booking, reference:row.full_name, particulars:booking.group, ...(booking.reference !== row.full_name ? {previous_reference:booking.reference} : {})};
      if (booking.reference !== row.full_name || !booking.particulars) {
        const update = await s.from("contact_enquiries").update({message:JSON.stringify(updatedBooking)}).eq("id",row.id).eq("message",row.message);
        if (update.error) throw update.error;
      }
      return NextResponse.json({bank:booking.bank, reference:row.full_name, particulars:booking.group, amount:"NZ$50.00"});
    }
    const stripe = getStripe(), site = paymentConfiguration().siteUrl;
    const session = await stripe.checkout.sessions.create({mode:"payment", customer_email:row.email, payment_method_types:["card"], line_items:[{quantity:1, price_data:{currency:"nzd",unit_amount:COACHING_AMOUNT, product_data:{name:"AKCC Coaching — 10 sessions",description:`Player: ${row.full_name} · ${booking.group}`}}}], metadata:{type:"coaching",coaching_id:row.id},payment_intent_data:{receipt_email:row.email},success_url:`${site}/coaching/payment?session_id={CHECKOUT_SESSION_ID}`,cancel_url:`${site}/coaching?payment=cancelled#coaching-payment`},{idempotencyKey:`coaching-${row.id}`});
    if (!session.url) throw new Error("Missing checkout URL");
    if (!booking.session_id) {
      const update = await s.from("contact_enquiries").update({message:JSON.stringify({...booking,session_id:session.id})}).eq("id",row.id).eq("message",row.message);
      if (update.error) throw update.error;
    }
    return NextResponse.json({url:session.url});
  } catch { return NextResponse.json({error:"Payment could not be started. If you already paid, do not pay again. Contact akcc.nzchess@gmail.com."},{status:503}); }
}
