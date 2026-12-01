"use server";
import { audit } from "@/lib/db";
import { requireUser } from "@/lib/auth";

export type ComposeState = { ok?: string; error?: string } | undefined;

/** Sends a branded email from the portal to any address, without needing an existing inbox message. Logged in Sent emails & texts. */
export async function sendComposedEmail(_: ComposeState, f: FormData): Promise<ComposeState> {
  const u = await requireUser();
  const to = String(f.get("to") ?? "").trim().toLowerCase().slice(0, 254);
  const subject = String(f.get("subject") ?? "").trim().slice(0, 200);
  const message = String(f.get("message") ?? "").trim().slice(0, 20000);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return { error: "Enter a valid email address." };
  if (!subject || !message) return { error: "Add a subject and a message." };
  const { inquiryReply } = await import("@/lib/emails");
  const { sendMail, REPLY_ADDRESS } = await import("@/lib/mail");
  const { SITE } = await import("@/lib/site");
  const m = inquiryReply(subject, message, f.get("book") === "on");
  const sent = await sendMail({ to, subject: m.subject, html: m.html, replyTo: REPLY_ADDRESS, bcc: SITE.email });
  if (!sent.ok) return { error: "The email couldn't be sent. Please try again in a minute." };
  await audit(u.id, "email_compose", `to ${to}: ${subject}`);
  return { ok: `Sent to ${to}.` };
}
