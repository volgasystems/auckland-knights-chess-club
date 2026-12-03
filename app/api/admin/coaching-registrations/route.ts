import { NextResponse } from "next/server";
import { getCurrentAdmin } from "@/lib/auth";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { getStripe } from "@/lib/stripe";
import { coachingRecord, COACHING_TYPE, confirmCoachingPayment } from "@/lib/coachingPayment";
import { validateCoachingFields } from "@/lib/coachingValidation";
async function manage(req:Request,remove=false){
 const admin=await getCurrentAdmin();if(!admin)return NextResponse.json({error:"Sign in again."},{status:401});
 if(!["admin","super_admin"].includes(admin.profile.role))return NextResponse.json({error:"Admin approval required."},{status:403});
 if(req.headers.get("origin")!==new URL(req.url).origin)return NextResponse.json({error:"Invalid request origin"},{status:403});
 try{
  const input=await req.json(),action=remove?"delete":input.action;
  if(typeof input.id!=="string" || !["edit","check","withdraw","delete"].includes(action))return NextResponse.json({error:"Invalid registration action."},{status:400});
  const s=createSupabaseServiceClient(),result=await s.from("contact_enquiries").select("*").eq("id",input.id).eq("enquiry_type",COACHING_TYPE).single();if(result.error)throw result.error;
  const row=result.data,b=coachingRecord(row);if(b.deleted_at)return NextResponse.json({error:"This registration was deleted."},{status:409});
  if(action==="check"){
   if(b.method!=="stripe" || !b.session_id)return NextResponse.json({ok:true,message:b.status==="paid"?"Payment is confirmed.":"Bank transfer is pending. Check the bank statement and use Confirm bank payment."});
   const session=await getStripe().checkout.sessions.retrieve(b.session_id);
   if(session.metadata?.type!=="coaching" || session.metadata?.coaching_id!==row.id)return NextResponse.json({error:"Checkout does not match this player."},{status:409});
   if(session.payment_status==="paid" && b.status!=="paid"){const emails=await confirmCoachingPayment(s,session);return NextResponse.json({ok:true,message:`Payment confirmed. ${emails.email_status==="sent"?"Payer and club emails sent.":"Some emails are pending; use Retry payment emails."}`});}
   return NextResponse.json({ok:true,message:`Card payment has not been received. Checkout status: ${session.status}. No charge was made by this check.`});
  }
  const now=new Date().toISOString();let values:any={};
  if(action==="edit"){
   const checked=validateCoachingFields({...input,method:b.method});if(Object.keys(checked.errors).length)return NextResponse.json({error:Object.values(checked.errors).join(" "),fields:checked.errors},{status:400});
   if(b.withdrawn_at)return NextResponse.json({error:"Withdrawn registrations cannot be edited."},{status:409});
   values={full_name:checked.values.player,email:checked.values.email,phone:checked.values.phone,subject:`10 coaching sessions — ${checked.values.group} — NZ$50`,message:JSON.stringify({...b,group:checked.values.group,reference:b.method==="bank_transfer"?checked.values.player:b.reference,particulars:checked.values.group,previous_details:{full_name:row.full_name,email:row.email,phone:row.phone,group:b.group},edited_at:now,edited_by:admin.user.id})};
  }else{
   if(typeof input.note!=="string" || input.note.trim().length<5 || input.note.length>500 || input.confirmed!==true)return NextResponse.json({error:"Confirm the action and enter a reason (5–500 characters)."},{status:400});
   let paid=b.status==="paid";
   if(b.method==="stripe" && b.session_id){
    const stripe=getStripe(),session=await stripe.checkout.sessions.retrieve(b.session_id);
    if(session.metadata?.type!=="coaching" || session.metadata?.coaching_id!==row.id)throw Error("Checkout mismatch");
    if(session.payment_status==="paid" && b.status!=="paid"){
     await confirmCoachingPayment(s,session);
     return NextResponse.json({error:"Card payment is confirmed. Refresh the report before withdrawing. Paid registrations cannot be deleted."},{status:409});
    }
    if(session.status==="open")await stripe.checkout.sessions.expire(session.id);
   }
   if(action==="delete" && paid)return NextResponse.json({error:"Paid registrations cannot be deleted. Use Withdraw instead."},{status:409});
   if(action==="withdraw" && b.withdrawn_at)return NextResponse.json({ok:true,message:"This registration is already withdrawn."});
   const update=action==="delete"?{deleted_at:now,deleted_by:admin.user.id,deletion_note:input.note.trim()}:{withdrawn_at:now,withdrawn_by:admin.user.id,withdrawal_note:input.note.trim(),refund_status:paid?"pending":"not_required"};
   values={message:JSON.stringify({...b,...update})};
  }
  const saved=await s.from("contact_enquiries").update({...values,updated_at:now}).eq("id",row.id).eq("message",row.message).select("id").maybeSingle();if(saved.error || !saved.data)throw Error("Concurrent update");
  return NextResponse.json({ok:true,message:action==="delete"?"Unpaid registration removed from the report. Audit history retained.":action==="withdraw"?"Registration withdrawn. Any paid amount is marked for refund review; no money has been refunded.":"Registration updated."});
 }catch{return NextResponse.json({error:"Unable to complete action. Refresh and check the latest payment status."},{status:409});}
}
export async function POST(req:Request){return manage(req);}
export async function DELETE(req:Request){return manage(req,true);}
