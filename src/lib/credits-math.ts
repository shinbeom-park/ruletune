import { LIMITS } from "@/lib/limits";

type LedgerRow = {
  delta: number;
  reason: string;
  jobId?: string | null;
  createdAt: string;
};

type CreditStatus =
  | { kind: "available"; remaining: number; nextDate: string | null }
  | { kind: "waiting"; remaining: 0; nextDate: string }
  | { kind: "exhausted"; remaining: 0; nextDate: null };

function seoulParts(iso: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: LIMITS.credits.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(iso));
  const value = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value);
  return { year: value("year"), month: value("month"), day: value("day") };
}

function formatSeoulDate(year: number, month: number, day: number) {
  const y = String(year).padStart(4, "0");
  const m = String(month).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function daysInMonth(year: number, month: number) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function nextCreditDate(firstSuccessIso: string): string {
  const { year, month, day } = seoulParts(firstSuccessIso);
  let nextYear = year;
  let nextMonth = month + LIMITS.credits.renewalAfterFirstSuccessMonths;
  if (nextMonth > 12) {
    nextYear += 1;
    nextMonth -= 12;
  }
  const last = daysInMonth(nextYear, nextMonth);
  const nextDay =
    LIMITS.credits.endOfMonthIfNoSameDay && day > last ? last : day;
  return formatSeoulDate(nextYear, nextMonth, nextDay);
}

function seoulToday(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: LIMITS.credits.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function creditBalance(rows: readonly LedgerRow[]) {
  return rows.reduce((sum, row) => sum + row.delta, 0);
}

export function renewalIdempotencyKey(userId: string, date: string) {
  return `renewal:${userId}:${date}`;
}

export function getCreditStatus(
  rows: readonly LedgerRow[],
  firstSuccessAt?: string | null,
): CreditStatus {
  const remaining = creditBalance(rows);
  const grants = rows.filter(
    (row) => row.reason === "signup" || row.reason === "monthly_renewal",
  ).length;
  const firstDebit = rows
    .filter((row) => row.reason === "job_success_debit")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0];
  const firstSuccess = firstSuccessAt || firstDebit?.createdAt || null;

  if (remaining > 0) {
    return {
      kind: "available",
      remaining,
      nextDate: firstSuccess ? nextCreditDate(firstSuccess) : null,
    };
  }

  if (grants < LIMITS.credits.betaMaxTotal && firstSuccess) {
    const nextDate = nextCreditDate(firstSuccess);
    if (seoulToday() < nextDate) {
      return { kind: "waiting", remaining: 0, nextDate };
    }
  }

  if (grants >= LIMITS.credits.betaMaxTotal) {
    return { kind: "exhausted", remaining: 0, nextDate: null };
  }

  return { kind: "exhausted", remaining: 0, nextDate: null };
}

export function debitIdempotencyKey(jobId: string) {
  return `debit:${jobId}`;
}
