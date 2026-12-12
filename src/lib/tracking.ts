// Client-side marketing measurement: GA4 (+ optional Google Ads and Meta Pixel).
// Every page is classified into a service category so ad audiences can be built per category
// regardless of which city/state page the visitor landed on (e.g. all wedding pages → "wedding").
// Event names follow GA4 recommended events where one exists (generate_lead, begin_checkout, purchase, sign_up).
import regions from "@/data/regions.json";

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
    fbq?: (...args: unknown[]) => void;
    dataLayer?: unknown[];
  }
}

/** Audience buckets. One per ad theme; service_slug keeps the finer detail (e.g. Muslim vs Jewish wedding). */
export type Category =
  | "wedding" | "quinceanera_sweet16" | "school_graduation" | "birthday_party" | "religious_event"
  | "corporate_event" | "general_event" | "real_estate" | "virtual_tour_3d" | "photo_booth"
  | "commercial_business" | "portrait_family" | "post_production" | "general";

/** service slug → [category, service type] */
const SERVICE_MAP: Record<string, [Category, "photo" | "video" | "photo_video" | "3d_tour" | "photo_booth" | "editing" | "live_stream"]> = {
  // Weddings (incl. cultural weddings and the pre-wedding funnel)
  "wedding-photography": ["wedding", "photo"],
  "wedding-videography": ["wedding", "video"],
  "indian-wedding-photography": ["wedding", "photo_video"],
  "pakistani-wedding-photography": ["wedding", "photo_video"],
  "muslim-wedding-photography": ["wedding", "photo_video"],
  "jewish-wedding-photography": ["wedding", "photo_video"],
  "chinese-wedding-photography": ["wedding", "photo_video"],
  "african-wedding-photography": ["wedding", "photo_video"],
  "same-sex-wedding-photography": ["wedding", "photo_video"],
  "elopement-photography": ["wedding", "photo_video"],
  "engagement-photography": ["wedding", "photo"],
  "engagement-videography": ["wedding", "video"],
  "engagement-party-photography": ["wedding", "photo_video"],
  "bridal-shower-photography": ["wedding", "photo_video"],
  "rehearsal-dinner-photography": ["wedding", "photo_video"],
  // Quinceañera / Sweet 16
  "quinceanera-photography": ["quinceanera_sweet16", "photo_video"],
  "sweet-16-photography": ["quinceanera_sweet16", "photo_video"],
  // School & graduation
  "prom-photography": ["school_graduation", "photo_video"],
  "graduation-party-photography": ["school_graduation", "photo_video"],
  "graduation-photography": ["school_graduation", "photo"],
  // Birthdays & family parties
  "birthday-party-photography": ["birthday_party", "photo_video"],
  "anniversary-party-photography": ["birthday_party", "photo_video"],
  "gender-reveal-baby-shower-photography": ["birthday_party", "photo_video"],
  "retirement-party-photography": ["birthday_party", "photo_video"],
  // Religious
  "bar-mitzvah-photography": ["religious_event", "photo_video"],
  "religious-ceremony-photography": ["religious_event", "photo_video"],
  // Corporate / conferences
  "conference-photography": ["corporate_event", "photo"],
  "conference-videography": ["corporate_event", "video"],
  "corporate-event-photography": ["corporate_event", "photo"],
  "corporate-videography": ["corporate_event", "video"],
  "trade-show-photography": ["corporate_event", "photo"],
  "gala-fundraiser-photography": ["corporate_event", "photo_video"],
  "award-ceremony-photography": ["corporate_event", "photo_video"],
  "holiday-party-photography": ["corporate_event", "photo_video"],
  "live-stream": ["corporate_event", "live_stream"],
  corporate: ["corporate_event", "photo_video"],
  // General events
  "event-photography": ["general_event", "photo"],
  "event-videography": ["general_event", "video"],
  "festival-community-event-photography": ["general_event", "photo_video"],
  events: ["general_event", "photo_video"],
  // Real estate
  "real-estate-photography": ["real_estate", "photo"],
  "real-estate-videography": ["real_estate", "video"],
  virtualtours: ["virtual_tour_3d", "3d_tour"],
  // Photo booth
  "photo-booth": ["photo_booth", "photo_booth"],
  // Commercial / business content
  "commercial-photography": ["commercial_business", "photo"],
  "commercial-videography": ["commercial_business", "video"],
  "product-photography": ["commercial_business", "photo"],
  "food-photography": ["commercial_business", "photo"],
  "music-videography": ["commercial_business", "video"],
  // Portraits & family
  "family-photography": ["portrait_family", "photo"],
  "maternity-photography": ["portrait_family", "photo"],
  "newborn-photography": ["portrait_family", "photo"],
  "dating-photography": ["portrait_family", "photo"],
  // Post-production
  "video-editing": ["post_production", "editing"],
  "photo-retouching": ["post_production", "editing"],
  // Hubs
  photographers: ["general", "photo"],
  videographers: ["general", "video"],
};

/** Industry and solution pages (/industries/x, /solutions/x) that map to a clear category. */
const VERTICAL_MAP: Record<string, Category> = {
  "real-estate": "real_estate",
  "event-venues": "general_event",
  "menu-photography": "commercial_business",
  "event-marketing-content": "corporate_event",
  "team-headshots": "corporate_event",
};

const REGION_SLUGS = new Set((regions as { slug: string }[]).map((r) => r.slug));
const REGION_CODE = new Map((regions as { slug: string; code: string }[]).map((r) => [r.slug, r.code]));

export type PageInfo = {
  page_type: string;
  service_category: Category;
  service_slug: string;
  service_type: string;
  location_state: string;
  location_city: string;
};

/** Classify any public URL. `search` is only used on /book (?service=…&city=…). */
export function classify(path: string, search = ""): PageInfo {
  const seg = path.split("?")[0].split("/").filter(Boolean);
  const info: PageInfo = { page_type: "other", service_category: "general", service_slug: "(none)", service_type: "(none)", location_state: "(none)", location_city: "(none)" };
  const setPlace = (place?: string) => {
    if (!place) return;
    if (REGION_SLUGS.has(place)) info.location_state = (REGION_CODE.get(place) || place).toUpperCase();
    else if (/-[a-z]{2}$/.test(place)) { info.location_city = place; info.location_state = place.slice(-2).toUpperCase(); }
  };
  const setService = (slug: string) => {
    const m = SERVICE_MAP[slug];
    if (!m) return false;
    info.service_slug = slug; info.service_category = m[0]; info.service_type = m[1];
    return true;
  };

  if (!seg.length) { info.page_type = "home"; return info; }
  const [a, b] = seg;

  if (a === "book") {
    const q = new URLSearchParams(search);
    info.page_type = b === "success" ? "booking_success" : "booking";
    const svc = q.get("service");
    if (svc) setService(svc);
    setPlace(q.get("city") || undefined);
    return info;
  }
  if (a === "industries" || a === "solutions") {
    info.page_type = a === "industries" ? "industry" : "solution";
    if (b) { info.service_slug = b; info.service_category = VERTICAL_MAP[b] ?? "commercial_business"; }
    return info;
  }
  if (setService(a)) {
    info.page_type = b ? (REGION_SLUGS.has(b) ? "service_state" : "service_city") : "service";
    setPlace(b);
    return info;
  }
  info.page_type = ({ contact: "contact", about: "info", faq: "info", support: "info", portfolio: "portfolio", resources: "resources", locations: "locations", careers: "careers", invoice: "invoice", offer: "offer", feedback: "feedback" } as Record<string, string>)[a] ?? "other";
  return info;
}

let current: PageInfo = classify("/");
export const currentPage = () => current;
export const setCurrentPage = (p: PageInfo) => { current = p; };

const META_EVENTS: Record<string, string> = {
  generate_lead: "Lead",
  phone_click: "Contact",
  email_click: "Contact",
  sms_click: "Contact",
  begin_checkout: "InitiateCheckout",
  purchase: "Purchase",
  sign_up: "Subscribe",
  search: "Search",
};

/** Send one event to GA4 (and Google Ads via the same tag), and the matching standard event to Meta. */
export function track(name: string, params: Record<string, unknown> = {}) {
  if (typeof window === "undefined") return;
  const p: Record<string, unknown> = { ...current, ...params };
  try { window.gtag?.("event", name, p); } catch {}
  const meta = META_EVENTS[name];
  if (meta && window.fbq) {
    const fb: Record<string, unknown> = { content_category: p.service_category, content_name: p.service_slug };
    if (typeof p.value === "number") { fb.value = p.value; fb.currency = p.currency || "USD"; }
    try { window.fbq("track", meta, fb, (p.event_id || p.transaction_id) ? { eventID: String(p.event_id || p.transaction_id) } : undefined); } catch {}
  }
}

/** Hand the visitor's own contact details to Google for enhanced conversions (Google hashes them). */
export function setUserData(d: { email?: string; phone?: string; firstName?: string; lastName?: string }) {
  if (typeof window === "undefined" || !window.gtag) return;
  const phone = (d.phone || "").replace(/[^\d+]/g, "");
  const e164 = phone ? (phone.startsWith("+") ? phone : phone.length === 10 ? `+1${phone}` : `+${phone}`) : undefined;
  const ud: Record<string, unknown> = {};
  if (d.email) ud.email = d.email.trim().toLowerCase();
  if (e164) ud.phone_number = e164;
  if (d.firstName || d.lastName) ud.address = { first_name: d.firstName?.trim(), last_name: d.lastName?.trim() };
  if (Object.keys(ud).length) try { window.gtag("set", "user_data", ud); } catch {}
}
