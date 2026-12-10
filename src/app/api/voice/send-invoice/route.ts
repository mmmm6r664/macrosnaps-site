// Invoice sender for the GHL Voice AI receptionist ("Jessica"). The agent only collects details; the price is always
// computed here from the published rates, so the AI can't quote or bill a wrong amount. Sends through the same
// createInvoice path as the admin panel (Stripe invoice + MacroSnaps email, bcc info@), acting as the portal owner.
// Guards: Bearer VOICE_AI_KEY, standard photo/video only (2–12 hrs), future dates only, one invoice per email+date
// per day, and a daily cap. Anything else → "a team member will send a custom quote".
import { NextResponse } from "next/server";
import { actingAs, type User } from "@/lib/auth";
import { hasDb, q, audit } from "@/lib/db";
import { createInvoice } from "@/app/admin/(panel)/invoices/actions";
import { voiceAuthorized, sayDate } from "@/lib/voiceAuth";
import { limited } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const DAILY_CAP = 25;
const PHOTO = { first: 250, extra: 100 };
const VIDEO = { first: 300, extra: 200 };
const cost = (r: { first: number; extra: number }, h: number) => r.first + r.extra * (h - 1);
const money = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

function parseDate(raw: string, now = new Date()): string | null {
  const s = raw.trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  let y: number, mo: number, d: number;
  if (m) [y, mo, d] = [+m[1], +m[2], +m[3]];
  else if ((m = s.match(/^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?$/))) [y, mo, d] = [m[3] ? (+m[3] < 100 ? 2000 + +m[3] : +m[3]) : NaN, +m[1], +m[2]];
  else {
    const t = new Date(/\d{4}/.test(s) ? s : `${s} ${now.getFullYear()}`);
    if (isNaN(+t)) return null;
    [y, mo, d] = [/\d{4}/.test(s) ? t.getFullYear() : NaN, t.getMonth() + 1, t.getDate()];
  }
  const today = new Date(now.toLocaleString("en-US", { timeZone: "America/New_York" }));
  today.setHours(0, 0, 0, 0);
  if (isNaN(y)) { y = today.getFullYear(); if (new Date(y, mo - 1, d) < today) y++; }
  const dt = new Date(y, mo - 1, d);
  if (dt.getMonth() !== mo - 1 || dt < today) return null;
  if (+dt - +today > 550 * 86_400_000) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

async function owner(): Promise<User | null> {
  const email = (process.env.MCP_ACT_AS ?? "").toLowerCase();
  const [u] = await q<User[]>`select id, email, name, role, active, true as totp_enabled from users
    where active and role in ('owner','admin') and (${email} = '' or lower(email) = ${email}) order by (role = 'owner') desc, id limit 1`;
  return u ?? null;
}

const reply = (ok: boolean, message: string, extra: Record<string, unknown> = {}) => NextResponse.json({ ok, ...extra, message });

export async function POST(req: Request) {
  if (!voiceAuthorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!hasDb) return reply(false, "Invoicing is unavailable right now. Tell the caller a team member will email the invoice today.");
  if (limited("voice-invoice", 10, 60_000)) return reply(false, "Too many requests. Tell the caller a team member will email the invoice shortly.");

  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const pick = (...k: string[]) => { for (const x of k) { const v = b[x]; if (v != null && String(v).trim()) return String(v).trim().slice(0, 200); } return ""; };

  let first = pick("first_name", "firstName"), last = pick("last_name", "lastName");
  if (!first || !last) { const parts = pick("name", "full_name").split(/\s+/).filter(Boolean); if (parts.length >= 2) { first = first || parts[0]; last = last || parts.slice(1).join(" "); } }
  const email = pick("email", "email_address").toLowerCase();
  const phone = pick("phone", "phone_number").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  const service = pick("service", "service_type").toLowerCase();
  const hours = Number(pick("hours", "number_of_hours").replace(/[^\d.]/g, ""));
  const date = parseDate(pick("date", "event_date", "shoot_date"));
  const city = pick("city", "location");
  const venue = pick("venue", "venue_address");
  const event = pick("event", "event_type");
  const start = pick("start_time", "time");

  const missing: string[] = [];
  if (!first || !last) missing.push("first and last name");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) missing.push("a valid email address (spell it back to confirm)");
  if (phone.length !== 10) missing.push("a 10-digit phone number");
  if (!date) missing.push("a future event date");
  if (!city) missing.push("the city");
  if (!(hours > 0)) missing.push("the number of hours");
  const photo = /photo|both/.test(service), video = /video|both/.test(service);
  if (!photo && !video) missing.push("whether they want photography, videography, or both");
  if (missing.length) return reply(false, `Not sent. Still need: ${missing.join(", ")}. Ask the caller, then try again.`);

  if (hours > 12) return reply(false, "Not sent: more than 12 hours or a multi-day event needs a custom quote. Tell the caller a team member will email a quote today.");
  const h = Math.max(2, Math.round(hours * 2) / 2); // 2-hour minimum, half-hour steps

  const [{ n: today }] = await q<{ n: number }[]>`select count(*)::int as n from audit_log where action = 'voice_invoice' and created_at > now() - interval '1 day'`;
  if (today >= DAILY_CAP) return reply(false, "Not sent (daily limit reached). Tell the caller a team member will email the invoice today.");
  const [dupe] = await q<{ detail: string }[]>`select detail from audit_log where action = 'voice_invoice' and created_at > now() - interval '1 day' and detail like ${`%${email} ${date}%`} limit 1`;
  if (dupe) return reply(true, `An invoice for this email and date was already sent in the last day. Tell the caller to check ${email}, including spam, and that it comes from MacroSnaps.`, { duplicate: true });

  const label = sayDate(date!).replace(/^\w+, /, ""); // "December 14, 2026" — the format invoice reminders read
  const where = [venue, city].filter(Boolean).join(", ");
  const lines: { description: string; price: number }[] = [];
  if (photo) lines.push({ description: `Photography — ${h} hours${event ? ` (${event})` : ""}`, price: cost(PHOTO, h) });
  if (video) lines.push({ description: `Videography — ${h} hours${event ? ` (${event})` : ""}`, price: cost(VIDEO, h) });
  const total = lines.reduce((t, l) => t + l.price, 0);

  // Due in 7 days, but never after the day before the shoot.
  const daysToShoot = Math.floor((+new Date(`${date}T12:00:00Z`) - Date.now()) / 86_400_000);
  const due = Math.max(0, Math.min(7, daysToShoot - 1));

  const u = await owner();
  if (!u) return reply(false, "Invoicing is unavailable right now. Tell the caller a team member will email the invoice today.");

  const f = new FormData();
  f.set("firstName", first); f.set("lastName", last); f.set("email", email); f.set("phone", phone);
  for (const l of lines) { f.append("desc", l.description); f.append("qty", "1"); f.append("price", String(l.price)); }
  f.set("memo", `${label}${start ? `, starting ${start}` : ""}${where ? ` — ${where}` : ""}. Requested by phone via the MacroSnaps receptionist.`);
  f.set("days", String(due)); f.set("send", "1");

  let invoiceId = "";
  try {
    const r = await actingAs.run(u, () => createInvoice(undefined, f));
    if (r?.error) return reply(false, `Not sent (${r.error}). Tell the caller a team member will email the invoice today.`);
  } catch (e) {
    const d = (e as { digest?: string })?.digest;
    if (typeof d === "string" && d.startsWith("NEXT_REDIRECT")) invoiceId = d.match(/in_[A-Za-z0-9]+/)?.[0] ?? "";
    else return reply(false, "Not sent (system error). Tell the caller a team member will email the invoice today.");
  }
  await audit(u.id, "voice_invoice", `${invoiceId} ${email} ${date} ${money(total)} ${first} ${last} ${phone}`);

  return reply(true,
    `Invoice sent to ${email} for ${lines.map((l) => `${l.description.split(" (")[0].toLowerCase()} (${money(l.price)})`).join(" and ")}, total ${money(total)}, for ${label}${city ? ` in ${city}` : ""}. ` +
    `Tell the caller it comes from MacroSnaps, to check spam if they don't see it, and that the date is reserved once it's paid.`,
    { invoice_id: invoiceId, total },
  );
}
