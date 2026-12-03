import { notifyCoachingPayment } from "@/lib/coachingNotification";
import { NextResponse } from "next/server";
import { getCurrentAdmin } from "@/lib/auth";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { coachingRecord, COACHING_TYPE } from "@/lib/coachingPayment";
export async function POST(req:Request){
 const admin=await getCurrentAdmin();if(!admin)return NextResponse.json({error:"Sign in again."},{status:401});
 if(!["admin","super_admin"].includes(admin.profile.role))return NextResponse.json({error:"Admin approval required."},{status:403});
 if(req.headers.get("origin")!==new URL(req.url).origin)return NextResponse.json({error:"Invalid request origin"},{status:403});
 try{const {id,note,received,retry_emails}=await req.json();if(typeof id!=="string" || (retry_emails!==true && (typeof note!=="string" || note.trim().length<5 || note.length>500 || received!==true)))return NextResponse.json({error:"Confirm receipt and enter a bank reference/note (5–500 characters)."},{status:400});
 const s=createSupabaseServiceClient();const result=await s.from("contact_enquiries").select("*").eq("id",id).eq("enquiry_type",COACHING_TYPE).single();if(result.error)throw result.error;
 const row=result.data,b=coachingRecord(row);if(b.deleted_at || b.withdrawn_at)return NextResponse.json({error:"This registration is withdrawn or deleted."},{status:409});if(b.status==="paid")return NextResponse.json({ok:true,...await notifyCoachingPayment(s,row)});if(retry_emails===true)return NextResponse.json({error:"Payment must be confirmed before sending receipt emails."},{status:409});if(b.method!=="bank_transfer")return NextResponse.json({error:"Only bank transfers may be manually confirmed."},{status:409});
 const update=await s.from("contact_enquiries").update({message:JSON.stringify({...b,status:"paid",confirmed_by:admin.user.id,confirmed_at:new Date().toISOString(),confirmation_note:note.trim()}),updated_at:new Date().toISOString()}).eq("id",id).eq("message",row.message).select("id").maybeSingle();if(update.error || !update.data)throw Error("Update conflict");const latest=await s.from("contact_enquiries").select("*").eq("id",id).single();if(latest.error)throw latest.error;return NextResponse.json({ok:true,...await notifyCoachingPayment(s,latest.data)});
 }catch{return NextResponse.json({error:"Could not confirm payment. Refresh and try again."},{status:409});}
}
