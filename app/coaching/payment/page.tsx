import PageShell from "@/components/PageShell";
import Link from "next/link";
import { getStripe } from "@/lib/stripe";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { confirmCoachingPayment } from "@/lib/coachingPayment";
export const dynamic="force-dynamic";
export const metadata={robots:{index:false,follow:false}};
export default async function CoachingResult({searchParams}:{searchParams:Promise<{session_id?:string}>}){
 const {session_id}=await searchParams;let paid=false;
 try{if(session_id?.startsWith("cs_") && session_id.length<250){const session=await getStripe().checkout.sessions.retrieve(session_id);await confirmCoachingPayment(createSupabaseServiceClient(),session);paid=true;}}catch{}
 return <PageShell><main className="container-page py-12"><div className="card p-8"><h1 className="text-3xl font-extrabold">{paid ? "Coaching payment confirmed" : "Coaching payment awaiting confirmation"}</h1><p className="mt-4">{paid ? "Thank you. Your NZ$50 payment for 10 coaching sessions has been received." : "We could not confirm this payment yet. If you have already paid, do not pay again. Contact akcc.nzchess@gmail.com."}</p><Link href="/coaching" className="btn-primary mt-6">Back to coaching</Link></div></main></PageShell>;
}
