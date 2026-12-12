// Meta Conversions API (server-side events) for the "MacroSnaps.com Pixel".
// Server events reach Meta even when the browser pixel is blocked (ad blockers, iOS privacy).
// Each one carries the same event_id as the browser event, so Meta counts it once.
// Needs META_CAPI_TOKEN (Events Manager > dataset > Settings > Conversions API > Generate access token)
// set in Vercel; without it this does nothing.
import "server-only";
import { createHash } from "crypto";

export const META_PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID || "1450206697328597";
const GRAPH = "https://graph.facebook.com/v21.0";

const sha = (v: string) => createHash("sha256").update(v).digest("hex");
const norm = (v?: string | null) => (v || "").trim().toLowerCase();
const phoneDigits = (v?: string | null) => {
  const d = (v || "").replace(/\D/g, "");
  return d.length === 10 ? `1${d}` : d;
};

export type MetaUser = {
  email?: string | null;
  phone?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  fbp?: string | null;
  fbc?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  externalId?: string | null;
};

/** Read the pixel's _fbp/_fbc cookies, IP and user agent from an incoming request. */
export function metaContextFromRequest(req: Request): Pick<MetaUser, "fbp" | "fbc" | "ip" | "userAgent"> {
  const cookie = req.headers.get("cookie") || "";
  const get = (k: string) => cookie.match(new RegExp(`(?:^|;\\s*)${k}=([^;]+)`))?.[1] ?? null;
  return {
    fbp: get("_fbp"),
    fbc: get("_fbc"),
    ip: (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || null,
    userAgent: req.headers.get("user-agent"),
  };
}

export async function sendMetaEvent(e: {
  name: "Purchase" | "Lead" | "InitiateCheckout" | "Contact";
  eventId: string;
  sourceUrl?: string;
  user: MetaUser;
  value?: number;
  currency?: string;
  contentCategory?: string;
  contentName?: string;
  eventTime?: number;
  actionSource?: "website" | "system_generated" | "other";
}) {
  const token = process.env.META_CAPI_TOKEN;
  if (!token) return { skipped: true };
  const u = e.user;
  const user_data: Record<string, unknown> = {};
  if (u.email) user_data.em = [sha(norm(u.email))];
  if (u.phone && phoneDigits(u.phone)) user_data.ph = [sha(phoneDigits(u.phone))];
  if (u.firstName) user_data.fn = [sha(norm(u.firstName))];
  if (u.lastName) user_data.ln = [sha(norm(u.lastName))];
  if (u.externalId) user_data.external_id = [sha(norm(u.externalId))];
  if (u.fbp) user_data.fbp = u.fbp;
  if (u.fbc) user_data.fbc = u.fbc;
  if (u.ip) user_data.client_ip_address = u.ip;
  if (u.userAgent) user_data.client_user_agent = u.userAgent;
  user_data.country = [sha("us")];

  const custom_data: Record<string, unknown> = {};
  if (typeof e.value === "number") { custom_data.value = e.value; custom_data.currency = e.currency || "USD"; }
  if (e.contentCategory) custom_data.content_category = e.contentCategory;
  if (e.contentName) custom_data.content_name = e.contentName;

  const body = {
    data: [{
      event_name: e.name,
      event_time: e.eventTime ?? Math.floor(Date.now() / 1000),
      event_id: e.eventId,
      action_source: e.actionSource || "website",
      event_source_url: e.sourceUrl || "https://www.macrosnaps.com/",
      user_data,
      custom_data,
    }],
    ...(process.env.META_CAPI_TEST_CODE ? { test_event_code: process.env.META_CAPI_TEST_CODE } : {}),
  };
  try {
    const r = await fetch(`${GRAPH}/${META_PIXEL_ID}/events?access_token=${encodeURIComponent(token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!r.ok) console.error("[meta-capi]", e.name, r.status, (await r.text()).slice(0, 300));
    return { ok: r.ok };
  } catch (err) {
    console.error("[meta-capi]", e.name, err);
    return { ok: false };
  }
}
