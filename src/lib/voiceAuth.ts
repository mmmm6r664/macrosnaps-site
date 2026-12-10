// Shared auth for the GHL Voice AI receptionist endpoints (/api/voice/*): Bearer VOICE_AI_KEY (or x-api-key).
import "server-only";
import { timingSafeEqual } from "crypto";

export function voiceAuthorized(req: Request): boolean {
  const want = process.env.VOICE_AI_KEY ?? "";
  const h = req.headers.get("authorization") ?? "";
  const got = h.replace(/^Bearer\s+/i, "") || req.headers.get("x-api-key") || "";
  if (want.length < 16 || got.length !== want.length) return false;
  return timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

/** "2026-12-14" → "Monday, December 14, 2026" for the agent to read aloud. */
export function sayDate(d: string): string {
  const t = new Date(`${d}T12:00:00Z`);
  return isNaN(+t) ? d : t.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}
