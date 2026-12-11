import { LIMITS } from "@/lib/limits";

export type CallKind = "analysis" | "explain" | "generate" | "retry";

type BudgetSnapshot = {
  limitKrw: number;
  spentKrw: number;
  reservedKrw: number;
  remainingKrw: number;
  hardStopActive: boolean;
};

export function minCallEstimateKrw() {
  return Math.min(...Object.values(LIMITS.aiCallEstimateKrw));
}

export function remainingKrw(
  limitKrw: number,
  spentKrw: number,
  reservedKrw: number,
) {
  return Math.max(limitKrw - spentKrw - reservedKrw, 0);
}

export function evaluateBudget(input: {
  limitKrw: number;
  spentKrw: number;
  reservedKrw: number;
  nextReserveKrw: number;
  hardStopActive: boolean;
}):
  | { ok: true; snapshot: BudgetSnapshot }
  | {
      ok: false;
      kind: "hard_stop" | "temporary";
      snapshot: BudgetSnapshot;
    } {
  const snapshot: BudgetSnapshot = {
    limitKrw: input.limitKrw,
    spentKrw: input.spentKrw,
    reservedKrw: input.reservedKrw,
    remainingKrw: remainingKrw(
      input.limitKrw,
      input.spentKrw,
      input.reservedKrw,
    ),
    hardStopActive: input.hardStopActive || input.spentKrw >= input.limitKrw,
  };

  if (snapshot.hardStopActive) {
    return { ok: false, kind: "hard_stop", snapshot };
  }
  if (input.nextReserveKrw > snapshot.remainingKrw) {
    return { ok: false, kind: "temporary", snapshot };
  }
  return { ok: true, snapshot };
}
