"use client";
// Sends the GA4 / Google Ads / Meta "purchase" event once per paid booking (deduplicated by booking reference,
// so a refresh or a second visit to the confirmation page doesn't count the sale twice).
import { useEffect } from "react";
import { track, setUserData, classify } from "@/lib/tracking";

export default function PurchaseTracker({ transactionId, value, serviceSlug, serviceName, packageName, coupon, email, phone }: {
  transactionId: string; value: number; serviceSlug: string; serviceName: string; packageName?: string; coupon?: string; email?: string; phone?: string;
}) {
  useEffect(() => {
    const key = `ms-purchase-${transactionId}`;
    try { if (localStorage.getItem(key)) return; } catch {}
    // Wait for the analytics tags to be set up (they load after consent is read).
    let tries = 0;
    const iv = setInterval(() => {
      tries++;
      if (!window.gtag && tries < 40) return;
      clearInterval(iv);
      if (!window.gtag) return; // analytics declined
      const cat = classify(`/${serviceSlug}`).service_category;
      setUserData({ email, phone });
      track("purchase", {
        transaction_id: transactionId,
        value,
        currency: "USD",
        coupon: coupon || undefined,
        booking_service: serviceSlug,
        service_category: cat,
        items: [{ item_id: serviceSlug, item_name: serviceName, item_category: cat, item_variant: packageName, price: value, quantity: 1 }],
      });
      try { localStorage.setItem(key, "1"); } catch {}
    }, 250);
    return () => clearInterval(iv);
  }, [transactionId, value, serviceSlug, serviceName, packageName, coupon, email, phone]);
  return null;
}
