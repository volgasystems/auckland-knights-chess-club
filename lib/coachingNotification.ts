import { createHash } from "node:crypto";
import { sendEmail } from "@/lib/email";
import { emailTextHtml } from "@/lib/emailTemplate";
const CLUB_EMAIL = "akcc.nzchess@gmail.com";
export function coachingEmailId(id: string, audience: "payer" | "club") {
  const hex = createHash("sha256").update(`coaching-payment-v1:${id}:${audience}`).digest("hex");
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-5${hex.slice(13,16)}-a${hex.slice(17,20)}-${hex.slice(20,32)}`;
}
async function deliver(s:any,row:any,audience:"payer"|"club") {
  const b=JSON.parse(row.message);
  if(b.version!==1 || b.status!=="paid" || b.amount_cents!==5000 || b.sessions!==10) throw Error("Confirmed coaching payment required");
  const id=coachingEmailId(row.id,audience),now=new Date().toISOString(),recipient=audience==="payer"?row.email:CLUB_EMAIL;
  const claim=await s.from("email_delivery_logs").insert({id,recipient_email:recipient,recipient_name:audience==="payer"?row.full_name:"Auckland Knights Chess Club",status:"queued",created_at:now});
  if(claim.error){
    if(claim.error.code!=="23505")throw claim.error;
    const prior=await s.from("email_delivery_logs").select("*").eq("id",id).single();if(prior.error)throw prior.error;
    if(prior.data.status==="sent")return "sent";
    if(prior.data.status==="queued" && Date.now()-Date.parse(prior.data.created_at)<120000)return "pending";
    const lock=await s.from("email_delivery_logs").update({status:"queued",created_at:now,error_message:null}).eq("id",id).eq("status",prior.data.status).eq("created_at",prior.data.created_at).select("id").maybeSingle();if(lock.error)throw lock.error;if(!lock.data)return "pending";
  }
  try{
    const details=`Player: ${row.full_name}\nCoaching group: ${b.group}\nPackage: 10 sessions\nAmount received: NZ$50.00\nPayment method: ${b.method==="stripe"?"Card (Stripe)":"Bank transfer"}\nReference: ${b.reference}\nParticulars: ${b.particulars || b.group}\nRegistration ID: ${row.id}`;
    const text=audience==="payer"?`Hello,\n\nThank you. Auckland Knights Chess Club has received your coaching payment.\n\n${details}\n\nYour payment is confirmed. Please keep this email for your records. For session arrangements or questions, contact ${CLUB_EMAIL}.\n\nAuckland Knights Chess Club`:`A coaching payment has been confirmed.\n\n${details}\nPayer/contact email: ${row.email}\nPhone: ${row.phone || "Not provided"}\n\nView the registration in Admin → Coaching.`;
    await sendEmail({to:recipient,subject:audience==="payer"?"AKCC coaching payment confirmed — NZ$50 / 10 sessions":"AKCC coaching payment received — NZ$50",text,html:emailTextHtml(text),replyTo:audience==="payer"?CLUB_EMAIL:row.email});
    const saved=await s.from("email_delivery_logs").update({status:"sent",sent_at:new Date().toISOString(),error_message:null}).eq("id",id);if(saved.error)throw saved.error;
    return "sent";
  }catch{
    const failed=await s.from("email_delivery_logs").update({status:"failed",error_message:"Coaching payment email failed. Retry from Admin > Coaching."}).eq("id",id);if(failed.error)throw failed.error;
    return "failed";
  }
}
export async function notifyCoachingPayment(s:any,row:any) {
  const results=await Promise.allSettled([deliver(s,row,"payer"),deliver(s,row,"club")]);
  const statuses=results.map(r=>r.status==="fulfilled"?r.value:"failed");
  return {payer:statuses[0],club:statuses[1],email_status:statuses.every(v=>v==="sent")?"sent":"pending"};
}
