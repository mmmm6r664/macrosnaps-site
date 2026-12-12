import { bookingFromInvoice } from "@/lib/invoiceBooking";
import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { stripe } from "@/lib/stripe";
import { sendMail, TEAM_INBOX } from "@/lib/mail";
import { SITE } from "@/lib/site";
import { markPaid } from "@/lib/records";
import { db, hasDb, q } from "@/lib/db";
import { ORIGIN } from "@/lib/emailTemplate";
import { bookingConfirmed, teamNewBooking } from "@/lib/emails";
import { onCheckoutExpired, when } from "@/lib/automations";
import { notifyInvoicePaid } from "@/lib/invoicePaid";
import { sendMetaEvent } from "@/lib/metaCapi";
import { classify } from "@/lib/tracking";

export async function POST(req: Request) {
  if (!stripe || !process.env.STRIPE_WEBHOOK_SECRET) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  const sig = req.headers.get("stripe-signature") || "";
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(await req.text(), sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch {
    return NextResponse.json({ error: "Bad signature" }, { status: 400 });
  }

  // Most methods (cards, wallets, Klarna, Afterpay) are paid at checkout. Delayed methods finish later
  // with checkout.session.async_payment_succeeded, so only confirm once the money is actually in.
  const isCheckout = event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded";
  if (isCheckout && (event.data.object as Stripe.Checkout.Session).payment_status === "paid") {
    const s = event.data.object as Stripe.Checkout.Session;
    const m = s.metadata || {};
    if (m.kind === "tip") {
      const { recordTip } = await import("@/lib/surveys");
      await recordTip(Number(m.survey_id) || 0, s.id, s.amount_total || 0, m.crew || "");
      return NextResponse.json({ received: true, tip: true });
    }
    const email = s.customer_details?.email || s.customer_email || "";
    const first = await markPaid(m.booking_ref, s.id, typeof s.payment_intent === "string" ? s.payment_intent : s.payment_intent?.id ?? null, s.amount_total || 0);
    if (first === false) return NextResponse.json({ received: true, duplicate: true }); // already confirmed; don't email twice
    // Meta Conversions API: same event_id as the browser Purchase on /book/success, so Meta counts it once.
    const slug = m.service_slug || "";
    const [fn, ...ln] = (m.customer_name || "").split(" ");
    await sendMetaEvent({
      name: "Purchase", eventId: m.booking_ref || s.id, sourceUrl: `${ORIGIN}/book/success`, eventTime: s.created,
      value: (s.amount_total || 0) / 100, currency: (s.currency || "usd").toUpperCase(),
      contentCategory: slug ? classify(`/${slug}`).service_category : undefined, contentName: slug || m.service,
      user: { email: s.customer_details?.email || s.customer_email, phone: s.customer_details?.phone || m.customer_phone, firstName: fn, lastName: ln.join(" "), fbp: m.fbp, fbc: m.fbc, userAgent: m.ua, ip: m.terms_signer_ip },
    }).catch(() => null);
    // Itemized lines saved with the booking.
    let lines: { label: string; amount: number }[] = [];
    let bookingId: number | null = null;
    let pretty = "";
    if (hasDb && m.booking_ref) {
      try {
        const r = await q<{ id: number; lines: { label: string; amount: number }[]; schedule: { date: string; start: string; end: string }[] }[]>`select id, lines, schedule from bookings where ref = ${m.booking_ref}`;
        if (r[0]) { lines = r[0].lines || []; bookingId = r[0].id; if (r[0].schedule?.length) pretty = when(r[0].schedule); }
      } catch (e) { console.error("[webhook] lines lookup failed", e); }
    }
    const total = `$${((s.amount_total || 0) / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })} USD`;
    const info = {
      firstName: m.customer_name || "", service: m.service || "Your booking", ref: m.booking_ref || "", schedule: pretty || m.schedule || "",
      city: m.city, venue: m.venue_address, lines: lines.length ? lines : [{ label: m.service || "Booking", amount: (s.amount_total || 0) / 100 }],
      total, phone: m.customer_phone, email, company: m.company, notes: m.notes,
    };
    const team = teamNewBooking(info, bookingId ? `${ORIGIN}/admin/bookings/${bookingId}` : undefined);
    await sendMail({ to: TEAM_INBOX, replyTo: email || undefined, subject: team.subject, html: team.html });
    if (email) {
      const c = bookingConfirmed(info);
      await sendMail({ to: email, replyTo: SITE.email, subject: c.subject, html: c.html });
    }
  }
  // Every paid invoice alerts the team. Invoices made in admin → Invoices also get a MacroSnaps receipt for the
  // client; invoices made elsewhere in Stripe keep Stripe's own receipt, so only the team alert goes out.
  if (event.type === "invoice.paid") {
    const inv = event.data.object as Stripe.Invoice;
    if ((inv.amount_paid ?? 0) > 0) {
      const opts = inv.metadata?.source === "admin" ? { team: true, client: true } : { team: true, client: false };
      await notifyInvoicePaid(inv.id!, opts).catch((e) => console.error("[webhook] invoice paid", e));
      // Invoice revenue (paid on Stripe's invoice page) to Meta, matched by the customer's email/phone.
      await sendMetaEvent({
        name: "Purchase", eventId: `inv_${inv.id}`, actionSource: "system_generated", eventTime: event.created,
        value: (inv.amount_paid || 0) / 100, currency: (inv.currency || "usd").toUpperCase(), contentName: "invoice",
        user: { email: inv.customer_email, phone: inv.customer_phone, firstName: (inv.customer_name || "").split(" ")[0], lastName: (inv.customer_name || "").split(" ").slice(1).join(" ") },
      }).catch(() => null);
      await bookingFromInvoice(inv).catch((e) => console.error("[webhook] invoice booking", e));
    }
  }
  // Customer left the payment page without paying → first abandoned-booking reminder.
  if (event.type === "checkout.session.expired") await onCheckoutExpired((event.data.object as Stripe.Checkout.Session).id).catch((e) => console.error("[webhook] expired", e));
  // Refunds made directly in the Stripe dashboard stay in sync with the admin portal.
  if (event.type === "charge.refunded" && hasDb) {
    const ch = event.data.object as Stripe.Charge;
    const pi = typeof ch.payment_intent === "string" ? ch.payment_intent : ch.payment_intent?.id;
    if (pi) {
      const sql = await db();
      await sql`update bookings set amount_refunded_cents = ${ch.amount_refunded},
        status = case when ${ch.amount_refunded} >= total_cents then 'refunded' else 'partially_refunded' end, updated_at = now()
        where stripe_payment_intent = ${pi}`;
    }
  }
  return NextResponse.json({ received: true });
}
