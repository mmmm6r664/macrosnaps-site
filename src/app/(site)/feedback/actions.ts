"use server";
import { redirect } from "next/navigation";
import { q } from "@/lib/db";
import { stripe } from "@/lib/stripe";
import { sendMail } from "@/lib/mail";
import { SITE } from "@/lib/site";
import { ORIGIN, p, esc } from "@/lib/emailTemplate";
import { notifyAdmins } from "@/lib/notify";
import { getSurvey, verifySurvey, surveyToken, reviewThanksEmail, reviewUrl, emailCrewMember, type Answers, type CrewRating } from "@/lib/surveys";

export type FState = { error?: string } | undefined;
const t = (f: FormData, k: string, n = 300) => String(f.get(k) ?? "").replace(/[<>]/g, "").trim().slice(0, n);
const r5 = (f: FormData, k: string) => { const n = Math.round(Number(f.get(k))); return n >= 1 && n <= 5 ? n : 0; };
const back = (id: number) => `/feedback/${id}?k=${surveyToken(id)}`;

export async function submitSurvey(_: FState, f: FormData): Promise<FState> {
  const id = Number(f.get("id")) || 0;
  if (!verifySurvey(id, t(f, "k", 80))) return { error: "This link isn't valid." };
  const s = await getSurvey(id);
  if (!s) return { error: "Survey not found." };
  if (s.submitted_at) redirect(back(id));

  const crewNames = f.getAll("crew_name").map((v) => String(v).replace(/[<>]/g, "").trim().slice(0, 80));
  const crewRoles = f.getAll("crew_role").map((v) => String(v).slice(0, 20));
  const crew: CrewRating[] = crewNames.map((name, i) => ({ name, role: crewRoles[i] || "Photographer", professionalism: r5(f, `prof_${i}`), punctuality: r5(f, `punct_${i}`) })).filter((c) => c.name || c.professionalism || c.punctuality);
  const a: Answers = {
    // Contact and event details come from the booking; the client only answers how they heard about us.
    name: s.name, email: s.email, phone: s.phone ?? "", heard: t(f, "heard", 120), event_date: s.event_date ?? "",
    location: s.location, repeat: "", services: s.services, crew,
    booking: r5(f, "booking"), editing: r5(f, "editing"), quality: r5(f, "quality"), recommend: r5(f, "recommend"), comments: t(f, "comments", 4000), tip: t(f, "tip", 5),
  };
  if (!a.booking || !a.editing || !a.quality || !a.recommend || crew.some((c) => !c.professionalism || !c.punctuality)) return { error: "Please answer every rating question (1 to 5)." };
  const ratings = [a.booking, a.editing, a.quality, a.recommend, ...crew.flatMap((c) => [c.professionalism, c.punctuality])];
  const avg = ratings.reduce((x, y) => x + y, 0) / ratings.length;
  const done = await q<{ id: number }[]>`update surveys set answers = ${JSON.stringify(a)}::jsonb, avg_rating = ${avg.toFixed(2)}, recommend = ${a.recommend}, submitted_at = now()
    where id = ${id} and submitted_at is null returning id`;
  if (!done.length) redirect(back(id));

  const happy = avg >= 4 && a.recommend >= 4;
  const review = await reviewUrl();
  if (happy && review) {
    const m = reviewThanksEmail(a.name || s.name, review, a.tip === "Yes" ? null : `${ORIGIN}${back(id)}#tip`);
    if ((await sendMail({ to: s.email, subject: m.subject, html: m.html })).ok) await q`update surveys set review_invited_at = now() where id = ${id}`;
  }
  const crewLine = crew.map((c) => `${c.name || c.role}: professionalism ${c.professionalism}/5, punctuality ${c.punctuality}/5`).join("; ");
  for (const c of crew) {
    if (!c.name) continue;
    await emailCrewMember(s.crew, c.name, `New feedback from ${a.name}`,
      p(`${esc(a.name)} rated you ${c.professionalism}/5 for professionalism and ${c.punctuality}/5 for punctuality at ${esc(s.event || "their event")}.`) +
      (a.comments ? p(`Their comments: &ldquo;${esc(a.comments.slice(0, 600))}&rdquo;`) : ""));
  }
  await notifyAdmins(`${happy ? "⭐" : "⚠️"} Feedback from ${a.name}: ${avg.toFixed(1)}/5`, `${s.event || "Event"}${s.event_date ? ` (${s.event_date})` : ""}. Booking ${a.booking}/5, editing ${a.editing}/5, quality ${a.quality}/5, recommend ${a.recommend}/5. ${crewLine}${a.comments ? `\n\n"${a.comments.slice(0, 600)}"` : ""}${happy ? "" : "\n\nLow rating: please follow up personally."}`, "/admin/feedback");

  if (a.tip === "Yes") {
    const amount = Math.round(Number(f.get("tip_amount")) * 100);
    if (amount >= 500 && amount <= 100000) return startTipCheckout(id, amount, s.email, tipCrew(s.crew, f));
  }
  redirect(`${back(id)}&sent=1`);
}

/** The crew member the client picked for the tip (must be someone on this booking). */
function tipCrew(crew: { name: string }[], f: FormData): string {
  const pick = t(f, "tip_crew", 120);
  const names = crew.map((c) => c.name).filter(Boolean);
  return names.includes(pick) ? pick : names.length === 1 ? names[0] : pick;
}

async function startTipCheckout(id: number, cents: number, email: string, crewName: string): Promise<FState> {
  if (!stripe) return { error: `Tips are temporarily unavailable. Please contact ${SITE.email}.` };
  const k = surveyToken(id);
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    customer_email: email,
    line_items: [{ quantity: 1, price_data: { currency: "usd", unit_amount: cents, product_data: { name: "Tip for your MacroSnaps crew", description: "100% goes to your photographer or videographer." } } }],
    metadata: { kind: "tip", survey_id: String(id), crew: crewName },
    payment_intent_data: { description: `Crew tip for ${crewName || "crew"} (survey ${id})`, metadata: { kind: "tip", survey_id: String(id), crew: crewName } },
    success_url: `${ORIGIN}/feedback/${id}?k=${k}&tip=done&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${ORIGIN}/feedback/${id}?k=${k}#tip`,
  });
  await q`update surveys set tip_session = ${session.id} where id = ${id}`;
  redirect(session.url!);
}

export async function leaveTip(_: FState, f: FormData): Promise<FState> {
  const id = Number(f.get("id")) || 0;
  if (!verifySurvey(id, t(f, "k", 80))) return { error: "This link isn't valid." };
  const s = await getSurvey(id);
  if (!s) return { error: "Not found." };
  const cents = Math.round(Number(f.get("tip_amount")) * 100);
  if (!(cents >= 500 && cents <= 100000)) return { error: "Please enter a tip between $5 and $1,000." };
  const crewName = tipCrew(s.crew, f);
  if (!crewName) return { error: "Please choose who the tip is for." };
  return startTipCheckout(id, cents, s.email, crewName);
}
