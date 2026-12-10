// Booking lookup for the GHL Voice AI receptionist ("Jessica"). GHL Custom Actions send a POST with the values the
// agent collected on the call; we answer with a short, speakable status. Protected by VOICE_AI_KEY (Bearer token).
// Privacy: exact matches only (full phone, full email or booking ref), and only what the caller needs to hear —
// no amounts, addresses, crew names or other clients' details.
import { timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { hasDb, db } from "@/lib/db";
import { limited } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

type Row = { ref: string; status: string; service_name: string; city: string | null; schedule: { date: string; start?: string; end?: string }[] | null; created_at: Date };

const STATUS: Record<string, string> = {
  pending_payment: "received, but the payment has not been completed yet",
  requested: "received and waiting for our team to confirm",
  paid: "received and paid — it's confirmed",
  confirmed: "confirmed",
  completed: "completed",
  cancelled: "cancelled",
  refunded: "refunded",
  partially_refunded: "partially refunded",
};

function authorized(req: Request): boolean {
  const want = process.env.VOICE_AI_KEY ?? "";
  const h = req.headers.get("authorization") ?? "";
  const got = h.replace(/^Bearer\s+/i, "") || req.headers.get("x-api-key") || "";
  if (want.length < 16 || got.length !== want.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

const say = (d: string) => {
  const t = new Date(`${d}T12:00:00Z`);
  return isNaN(+t) ? d : t.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
};

export async function POST(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (limited("voice-lookup", 60, 60_000)) return NextResponse.json({ found: false, message: "Lookup is busy. Tell the caller a team member will confirm their booking shortly." }, { status: 429 });
  if (!hasDb) return NextResponse.json({ found: false, message: "Booking system unavailable. Tell the caller a team member will confirm shortly." });

  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const pick = (...k: string[]) => { for (const x of k) { const v = b[x]; if (v != null && String(v).trim()) return String(v).trim().slice(0, 200); } return ""; };
  const phone = pick("phone", "phone_number", "caller_phone", "phoneNumber").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  const email = pick("email", "email_address").toLowerCase();
  const ref = pick("booking_ref", "booking_reference", "ref", "reference").toUpperCase().replace(/\s+/g, "");

  if (phone.length !== 10 && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) && !/^MS-[A-Z0-9]{5,}$/.test(ref)) {
    return NextResponse.json({ found: false, message: "Ask the caller for the phone number or email address they used when booking, then try again." });
  }

  const sql = await db();
  const rows = await sql<Row[]>`
    select ref, status, service_name, city, schedule, created_at from bookings
    where (${phone.length === 10} and right(regexp_replace(coalesce(phone,''), '[^0-9]', '', 'g'), 10) = ${phone})
       or (${email !== ""} and lower(email) = ${email})
       or (${ref !== ""} and upper(ref) = ${ref})
    order by created_at desc limit 5`;

  if (!rows.length) {
    const [inq] = await sql<{ created_at: Date }[]>`
      select created_at from inquiries where kind = 'contact' and (
        (${phone.length === 10} and right(regexp_replace(coalesce(phone,''), '[^0-9]', '', 'g'), 10) = ${phone})
        or (${email !== ""} and lower(email) = ${email})) order by created_at desc limit 1`;
    return NextResponse.json({
      found: false,
      inquiry_received: !!inq,
      message: inq
        ? `No booking found, but we received their message/inquiry on ${say(inq.created_at.toISOString().slice(0, 10))}. Tell the caller the team has it and will reply soon.`
        : "No booking found with that information. Ask if they may have used a different phone number or email. If still not found, tell them a team member will look into it and follow up.",
    });
  }

  const bookings = rows.map((r) => {
    const days = (r.schedule ?? []).map((s) => s.date).filter(Boolean);
    const when = days.length ? days.map(say).join(" and ") : "date to be confirmed";
    return { ref: r.ref, service: r.service_name, date: when, city: r.city ?? "", status: STATUS[r.status] ?? r.status };
  });
  const lines = bookings.map((x) => `${x.service}${x.city ? ` in ${x.city}` : ""} on ${x.date}: ${x.status} (reference ${x.ref})`);
  return NextResponse.json({
    found: true,
    count: bookings.length,
    bookings,
    message: `Found ${bookings.length} booking${bookings.length > 1 ? "s" : ""}. ${lines.join(". ")}. Do not share prices or crew details; for changes, tell the caller a team member will follow up.`,
  });
}
