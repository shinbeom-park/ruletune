import { LIMITS } from "@/lib/limits";

function seoulDateString(isoOrNow: string | Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: LIMITS.credits.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(isoOrNow));
}

export function seoulDayStartUtc(now: Date = new Date()): Date {
  const day = seoulDateString(now);
  return new Date(`${day}T00:00:00+09:00`);
}

export function isSameSeoulDay(iso: string, now: Date = new Date()) {
  return seoulDateString(iso) === seoulDateString(now);
}
