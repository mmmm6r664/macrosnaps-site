"use client";
import { useActionState, useState } from "react";
import { submitSurvey, leaveTip, type FState } from "@/app/(site)/feedback/actions";

type Crew = { name: string; role: string };
import { firstName } from "@/lib/names";

type S = { name: string; email: string; phone: string; event_date: string; location: string; services: string; crew: Crew[] };
const field = "w-full border border-black/15 bg-white px-3 py-3 outline-none focus:border-[#8a7a2b]";
const label = "mb-1.5 block text-xs font-semibold uppercase tracking-[.15em] text-black/55";
const TIPS = [20, 50, 100];

function Rating({ name, q, star = 0 }: { name: string; q: string; star?: number }) {
  const [value, setValue] = useState(star);
  return (
    <fieldset className="sm:col-span-2">
      <legend className="mb-2 text-sm font-semibold">{q}</legend>
      <div className="flex gap-1" role="radiogroup">
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className="cursor-pointer" title={`${n} star${n > 1 ? "s" : ""}`}>
            <input type="radio" name={name} value={n} required checked={value === n} onChange={() => setValue(n)} className="sr-only" aria-label={`${n} star${n > 1 ? "s" : ""}`} />
            <span aria-hidden="true" className={`block text-4xl leading-none transition-colors ${n <= value ? "text-[#ccba56]" : "text-black/25"}`}>★</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function TipAmount({ crew }: { crew: string[] }) {
  const [v, setV] = useState("50");
  return (
    <div className="mt-3 space-y-3">
      {crew.length > 1 && (
        <div>
          <label className={label} htmlFor="tip-crew">Who is this tip for? *</label>
          <select id="tip-crew" name="tip_crew" required defaultValue="" className={field}>
            <option value="" disabled>Choose a crew member</option>
            {crew.map((n) => <option key={n} value={n}>{firstName(n)}</option>)}
          </select>
        </div>
      )}
      {crew.length === 1 && <input type="hidden" name="tip_crew" value={crew[0]} />}
      <div className="flex flex-wrap items-center gap-2">
      {TIPS.map((n) => <button key={n} type="button" onClick={() => setV(String(n))} className={`border px-4 py-2 text-sm ${v === String(n) ? "border-black bg-black text-white" : "border-black/15"}`}>${n}</button>)}
      <label className="flex items-center gap-1 text-sm">Other $<input name="tip_amount" type="number" min={5} max={1000} step="1" value={v} onChange={(e) => setV(e.target.value)} className="w-24 border border-black/15 px-2 py-2" aria-label="Tip amount in dollars" /></label>
      </div>
    </div>
  );
}

export function SurveyForm({ id, k, s, heard, star = 0 }: { id: number; k: string; s: S; heard: string[]; star?: number }) {
  const crewNames = s.crew.map((c) => c.name).filter(Boolean);
  const [st, act, pending] = useActionState<FState, FormData>(submitSurvey, undefined);
  const [tip, setTip] = useState("No");
  const [crew, setCrew] = useState<Crew[]>(s.crew.length ? s.crew : [{ name: "", role: s.services === "Videography" ? "Videographer" : "Photographer" }]);
  return (
    <form action={act} className="grid gap-6 sm:grid-cols-2">
      <input type="hidden" name="id" value={id} /><input type="hidden" name="k" value={k} />
      <div><label className={label} htmlFor="sv-heard">How did you hear about us? *</label><select id="sv-heard" name="heard" required defaultValue="" className={field}><option value="" disabled>Choose one</option>{heard.map((h) => <option key={h}>{h}</option>)}</select></div>

      {crew.map((c, i) => (
        <div key={i} className="space-y-5 border-t border-black/10 pt-6 sm:col-span-2">
          <h2 className="font-serif text-2xl">{c.role} satisfaction</h2>
          <input type="hidden" name="crew_role" value={c.role} />
          {c.name
            ? <div><span className={label}>Name of your {c.role.toLowerCase()}</span><p className={field}>{firstName(c.name)}</p><input type="hidden" name="crew_name" value={c.name} /></div>
            : <div><label className={label} htmlFor={`sv-cn-${i}`}>Name of your {c.role.toLowerCase()} *</label><input id={`sv-cn-${i}`} name="crew_name" required className={field} /></div>}
          <Rating star={star} name={`prof_${i}`} q={`How would you rate the professionalism of your ${c.role.toLowerCase()}?`} />
          <Rating star={star} name={`punct_${i}`} q={`How would you rate the punctuality of your ${c.role.toLowerCase()}?`} />
        </div>
      ))}
      <div className="flex flex-wrap gap-3 sm:col-span-2">
        <button type="button" onClick={() => setCrew([...crew, { name: "", role: "Photographer" }])} className="border border-black/15 px-3 py-2 text-sm">+ Add another photographer</button>
        <button type="button" onClick={() => setCrew([...crew, { name: "", role: "Videographer" }])} className="border border-black/15 px-3 py-2 text-sm">+ Add a videographer</button>
      </div>

      <div className="space-y-5 border-t border-black/10 pt-6 sm:col-span-2">
        <h2 className="font-serif text-2xl">Your experience</h2>
        <Rating star={star} name="booking" q="How satisfied were you with the entire booking process?" />
        <Rating star={star} name="editing" q="How would you rate the editing of your photos or video?" />
        <Rating star={star} name="quality" q="How satisfied are you with the final quality of your photos or video?" />
        <Rating star={star} name="recommend" q="How likely are you to recommend us to others?" />
        <div><label className={label} htmlFor="sv-c">Any additional comments, feedback or suggestions?</label><textarea id="sv-c" name="comments" rows={4} className={field} /></div>
      </div>

      <fieldset id="tip" className="border-t border-black/10 pt-6 sm:col-span-2">
        <legend className="font-serif text-2xl">Would you like to tip your photographer or videographer?</legend>
        <p className="mt-1 text-sm text-black/60">Optional. 100% of tips go to your crew. You&apos;ll pay securely by card after submitting.</p>
        <div className="mt-3 flex gap-4">{["Yes", "No"].map((o) => <label key={o} className="flex items-center gap-2"><input type="radio" name="tip" value={o} checked={tip === o} onChange={() => setTip(o)} />{o}</label>)}</div>
        {tip === "Yes" && <TipAmount crew={crewNames} />}
      </fieldset>

      {st?.error && <p role="alert" className="text-sm text-red-700 sm:col-span-2">{st.error}</p>}
      <button disabled={pending} className="bg-black px-8 py-4 text-sm font-semibold uppercase tracking-[.2em] text-white hover:bg-[#8a7a2b] disabled:opacity-50 sm:col-span-2 sm:justify-self-start">{pending ? "Sending…" : tip === "Yes" ? "Submit & continue to tip" : "Submit feedback"}</button>
    </form>
  );
}

export function TipForm({ id, k, crew }: { id: number; k: string; crew: string[] }) {
  const [st, act, pending] = useActionState<FState, FormData>(leaveTip, undefined);
  return (
    <form action={act} className="mt-2">
      <input type="hidden" name="id" value={id} /><input type="hidden" name="k" value={k} />
      <TipAmount crew={crew} />
      {st?.error && <p role="alert" className="mt-2 text-sm text-red-700">{st.error}</p>}
      <button disabled={pending} className="mt-4 bg-black px-6 py-3 text-sm font-semibold uppercase tracking-[.15em] text-white hover:bg-[#8a7a2b] disabled:opacity-50">{pending ? "Opening checkout…" : "Leave a tip"}</button>
    </form>
  );
}
