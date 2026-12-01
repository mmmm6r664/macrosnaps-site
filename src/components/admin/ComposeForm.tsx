"use client";
import { useActionState } from "react";
import { sendComposedEmail, type ComposeState } from "@/app/admin/(panel)/compose/actions";
import { noReset } from "./noReset";
import { inputCls, labelCls, btnGold } from "./ui";

export default function ComposeForm({ defaults }: { defaults: { to: string; subject: string; message: string } }) {
  const [s, act, pending] = useActionState<ComposeState, FormData>(sendComposedEmail, undefined);
  return (
    <form onSubmit={noReset(act)} className="space-y-3">
      <p className="text-sm text-black/60">Sent from info@e.macrosnaps.com. Your sign-off is added automatically.</p>
      <div><label className={labelCls} htmlFor="ct">To</label><input id="ct" name="to" type="email" defaultValue={defaults.to} required className={inputCls} /></div>
      <div><label className={labelCls} htmlFor="cs">Subject</label><input id="cs" name="subject" defaultValue={defaults.subject} required className={inputCls} /></div>
      <div><label className={labelCls} htmlFor="cm">Message</label><textarea id="cm" name="message" rows={12} defaultValue={defaults.message} required className={inputCls} /></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="book" className="accent-[#a8963b]" />Add a “Book your date online” button</label>
      <button disabled={pending} className={`${btnGold} w-full`}>{pending ? "Sending…" : "Send email"}</button>
      {s && <p role="status" className={`rounded px-3 py-2 text-sm ${s.error ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-800"}`}>{s.error ?? s.ok}</p>}
    </form>
  );
}
