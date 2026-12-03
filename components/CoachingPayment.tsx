"use client";
import { useRef, useState } from "react";
import { validateCoachingFields } from "@/lib/coachingValidation";

export default function CoachingPayment() {
  const id = useRef("");
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [bank, setBank] = useState<any>(null);
  const fieldClass = "mt-1 w-full rounded-md border p-3";
  const attributes = (name: string) => ({ id: `coaching-${name}`, "aria-invalid": !!fields[name], "aria-describedby": fields[name] ? `coaching-${name}-error` : name === "phone" ? "coaching-phone-help" : undefined });
  const fieldError = (name: string) => fields[name] ? <span id={`coaching-${name}-error`} className="mt-1 block text-sm text-red-700">{fields[name]}</span> : null;
  function focusError(form: HTMLFormElement, errors: Record<string,string>) {
    const element = form.elements.namedItem(Object.keys(errors)[0]);
    if (element instanceof HTMLElement) element.focus();
  }
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (busy) return;
    const form = e.currentTarget, data = Object.fromEntries(new FormData(form));
    const validated = validateCoachingFields(data);
    setFields(validated.errors); setError("");
    if (Object.keys(validated.errors).length) { focusError(form, validated.errors); return; }
    setBusy(true);
    try {
      const key = "akcc-coaching-checkout:" + JSON.stringify(validated.values);
      try { id.current = sessionStorage.getItem(key) || ""; } catch { id.current = ""; }
      if (!id.current) { id.current = crypto.randomUUID(); try { sessionStorage.setItem(key,id.current); } catch {} }
      const response = await fetch("/api/coaching/checkout", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...validated.values,id:id.current})});
      const result = await response.json();
      if (!response.ok) {
        if (result.fields) { setFields(result.fields); focusError(form,result.fields); }
        throw Error(result.error);
      }
      if (result.url) window.location.assign(result.url); else setBank(result);
    } catch (e:any) { setError(e.message || "Please try again."); }
    finally { setBusy(false); }
  }
  return <section id="coaching-payment" className="card mt-8 scroll-mt-28 p-6 sm:p-8">
    <h2 className="text-2xl font-extrabold">Coaching — 10-session package</h2>
    <p className="mt-2 text-xl font-bold">NZ$50 total <span className="text-base font-normal text-stone-600">· NZ$5 per session</span></p>
    <p className="mt-2 text-stone-600">Register one player per package. All fields are required. Use a parent or guardian’s email and New Zealand phone number for junior players.</p>
    {bank ? <div className="mt-5 rounded-xl bg-amber-50 p-5">
      <h3 className="text-lg font-bold">Bank transfer — awaiting payment</h3>
      <dl className="mt-3 space-y-2">
        <div><dt className="font-bold">Account name</dt><dd>{bank.bank.name}</dd></div>
        <div><dt className="font-bold">Account number</dt><dd>{bank.bank.account_number}</dd></div>
        <div><dt className="font-bold">Amount</dt><dd>NZ$50.00</dd></div>
        <div><dt className="font-bold">Reference — player’s name</dt><dd>{bank.reference}</dd></div>
        <div><dt className="font-bold">Particulars — coaching group</dt><dd>{bank.particulars}</dd></div>
      </dl>
      <p className="mt-4">Save these details. Enter the player’s name as the reference and the coaching group as the particulars. Your payment is pending until the club verifies receipt. Do not pay again if you have already transferred the money.</p>
    </div> : <form noValidate onSubmit={submit} className="mt-5 grid gap-4 sm:grid-cols-2">
      <div><label htmlFor="coaching-player">Player’s full name</label><input {...attributes("player")} name="player" required minLength={2} maxLength={100} className={fieldClass} autoComplete="name" disabled={busy}/>{fieldError("player")}</div>
      <div><label htmlFor="coaching-email">Email</label><input {...attributes("email")} name="email" type="email" required maxLength={254} className={fieldClass} autoComplete="email" disabled={busy}/>{fieldError("email")}</div>
      <div><label htmlFor="coaching-phone">New Zealand phone number</label><input {...attributes("phone")} name="phone" type="tel" inputMode="tel" required maxLength={40} className={fieldClass} autoComplete="tel" disabled={busy}/><p id="coaching-phone-help" className="mt-1 text-sm text-stone-600">NZ mobile or landline, e.g. 021 123 4567 or +64 9 379 1234.</p>{fieldError("phone")}</div>
      <div><label htmlFor="coaching-group">Coaching group</label><select {...attributes("group")} name="group" required className={fieldClass} disabled={busy} defaultValue=""><option value="">Select group</option><option>Beginner</option><option>Junior</option><option>Intermediate</option></select>{fieldError("group")}</div>
      <div><label htmlFor="coaching-method">Payment method</label><select {...attributes("method")} name="method" required className={fieldClass} disabled={busy} defaultValue="stripe"><option value="stripe">Card payment</option><option value="bank_transfer">Bank transfer</option></select>{fieldError("method")}</div>
      <div className="flex items-end"><button disabled={busy} className="btn-primary w-full disabled:opacity-50">{busy ? "Processing…" : "Continue — NZ$50"}</button></div>
    </form>}
    {error && <p role="alert" className="mt-4 text-red-700">{error}</p>}
  </section>;
}
