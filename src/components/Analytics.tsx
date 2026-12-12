"use client";
// Google Analytics 4 (+ optional Google Ads and Meta Pixel) + StatCounter + first-party page views.
// Loads on public pages unless the visitor declined cookies; never on admin/staff/client portals.
// Page views are sent by hand on every route change, tagged with the page's service category / location
// (see src/lib/tracking.ts), so audiences like "visited any wedding page" can be built in GA4, Google Ads and Meta.
import Script from "next/script";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { classify, setCurrentPage, track, currentPage } from "@/lib/tracking";

/** GA4 property "MacroSnaps.com" (stream "MacroSnaps.com Web"). */
const GA_ID = "G-KPD19HMEW3";
/** The earlier GA4 property keeps receiving data too, so its history continues. */
const GA_LEGACY_ID = process.env.NEXT_PUBLIC_GA_ID || "G-YMGR75GPME";
/** Optional: Google Ads tag (AW-…) for remarketing lists and conversion tracking. */
const ADS_ID = process.env.NEXT_PUBLIC_GOOGLE_ADS_ID || "";
/** Meta (Facebook) Pixel. */
const META_PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID || "1450206697328597"; // "MacroSnaps.com Pixel" (MacroHype LLC business), connected to the MacroSnaps ad account
const SC_PROJECT = 12926296;
const SC_SECURITY = "75fb2d0f";
const PRIVATE = /^\/(admin|staff|account|ms-|sign)/;

/** First-party page view + time-on-page tracking (no cookies; see /api/t). */
function useFirstParty(path: string) {
  useEffect(() => {
    if (PRIVATE.test(path)) return;
    let sid = "";
    try { sid = sessionStorage.getItem("ms-sid") || ""; if (!sid) { sid = Math.random().toString(36).slice(2) + Date.now().toString(36); sessionStorage.setItem("ms-sid", sid); } } catch { sid = Math.random().toString(36).slice(2); }
    const u = new URLSearchParams(location.search);
    let ref = document.referrer;
    try { if (sessionStorage.getItem("ms-ref-used")) ref = location.origin; else sessionStorage.setItem("ms-ref-used", "1"); } catch {}
    const start = Date.now();
    let id = 0, hidden = 0, hiddenAt = 0;
    const body = { k: "view", sid, p: path, r: ref, us: u.get("utm_source") ?? undefined, um: u.get("utm_medium") ?? undefined, uc: u.get("utm_campaign") ?? undefined };
    fetch("/api/t", { method: "POST", body: JSON.stringify(body), keepalive: true }).then((r) => (r.status === 200 ? r.json() : null)).then((j) => { id = j?.id ?? 0; }).catch(() => {});
    const send = () => { if (!id) return; const ms = Date.now() - start - hidden - (hiddenAt ? Date.now() - hiddenAt : 0); navigator.sendBeacon?.("/api/t", JSON.stringify({ k: "ping", id, sid, ms })); };
    const vis = () => { if (document.visibilityState === "hidden") { hiddenAt = Date.now(); send(); } else if (hiddenAt) { hidden += Date.now() - hiddenAt; hiddenAt = 0; } };
    document.addEventListener("visibilitychange", vis);
    const iv = setInterval(send, 120000); // cost: rare pings; time on page is mainly sent when the tab is hidden or closed
    return () => { send(); clearInterval(iv); document.removeEventListener("visibilitychange", vis); };
  }, [path]);
}

let tagsReady = false;
/** Queue the Google tag and Meta Pixel commands in order (the scripts themselves load via <Script>). */
function initTags() {
  if (tagsReady) return;
  tagsReady = true;
  const w = window;
  w.dataLayer = w.dataLayer || [];
  // eslint-disable-next-line prefer-rest-params
  w.gtag = w.gtag || function gtag() { w.dataLayer!.push(arguments); };
  w.gtag("consent", "default", { ad_storage: "granted", ad_user_data: "granted", ad_personalization: "granted", analytics_storage: "granted" });
  w.gtag("js", new Date());
  // Page views are sent manually on each route change (with the page's service category), so turn off the automatic one.
  w.gtag("config", GA_ID, { send_page_view: false });
  if (GA_LEGACY_ID && GA_LEGACY_ID !== GA_ID) w.gtag("config", GA_LEGACY_ID, { send_page_view: false });
  if (ADS_ID) w.gtag("config", ADS_ID, { allow_enhanced_conversions: true });
  if (META_PIXEL_ID && !w.fbq) {
    type Fbq = ((...a: unknown[]) => void) & { queue: unknown[]; callMethod?: (...a: unknown[]) => void; loaded: boolean; version: string; push: unknown };
    const fbq = function (...args: unknown[]) { if (fbq.callMethod) fbq.callMethod(...args); else fbq.queue.push(args); } as Fbq;
    fbq.queue = []; fbq.loaded = true; fbq.version = "2.0"; fbq.push = fbq;
    w.fbq = fbq;
    (w as unknown as { _fbq: Fbq })._fbq = fbq;
    fbq("init", META_PIXEL_ID);
  }
}

/** Phone, email, text and "Book" button clicks anywhere on the site. */
function onDocumentClick(e: MouseEvent) {
  const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
  if (!a) return;
  const href = a.getAttribute("href") || "";
  const label = (a.textContent || "").trim().slice(0, 80);
  if (href.startsWith("tel:")) track("phone_click", { link_url: href, link_text: label });
  else if (href.startsWith("mailto:")) track("email_click", { link_url: href.split("?")[0], link_text: label });
  else if (href.startsWith("sms:") || href.includes("wa.me/")) track("sms_click", { link_url: href.split("?")[0], link_text: label });
  else if (/^(https:\/\/(www\.)?macrosnaps\.com)?\/book(\?|$)/.test(href)) {
    const svc = new URL(href, location.origin).searchParams.get("service") || currentPage().service_slug;
    track("book_now_click", { link_text: label, booking_service: svc });
  }
}

export default function Analytics() {
  const path = usePathname() || "/";
  useFirstParty(path);
  const [declined, setDeclined] = useState(true);
  useEffect(() => {
    const read = () => { try { setDeclined(localStorage.getItem("ms-cookie-consent") === "declined"); } catch { setDeclined(false); } };
    read();
    window.addEventListener("cookie-consent", read);
    return () => window.removeEventListener("cookie-consent", read);
  }, []);
  const enabled = !declined && !PRIVATE.test(path);

  useEffect(() => {
    if (!enabled) return;
    initTags();
    document.addEventListener("click", onDocumentClick, true);
    return () => document.removeEventListener("click", onDocumentClick, true);
  }, [enabled]);

  // One page view per route, tagged with the page's category. The short delay lets Next.js set the new <title>.
  useEffect(() => {
    if (!enabled) return;
    initTags();
    const info = classify(path, location.search);
    setCurrentPage(info);
    const t = setTimeout(() => {
      window.gtag?.("event", "page_view", { page_location: location.href, page_path: path, page_title: document.title, content_group: info.service_category, ...info });
      if (window.fbq) {
        window.fbq("track", "PageView");
        if (info.service_slug !== "(none)") window.fbq("track", "ViewContent", { content_category: info.service_category, content_name: info.service_slug, content_type: info.page_type });
      }
    }, 60);
    return () => clearTimeout(t);
  }, [enabled, path]);

  if (!enabled) return null;
  return (
    <>
      <Script id="sc-config" strategy="afterInteractive">{`var sc_project=${SC_PROJECT};var sc_invisible=1;var sc_security="${SC_SECURITY}";`}</Script>
      <Script src="https://www.statcounter.com/counter/counter.js" strategy="afterInteractive" />
      <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`} strategy="afterInteractive" />
      {META_PIXEL_ID && <Script src="https://connect.facebook.net/en_US/fbevents.js" strategy="afterInteractive" />}
    </>
  );
}
