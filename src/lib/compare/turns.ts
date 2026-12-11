import type { CompareSurvey } from "@/lib/compare/contract";
import { LIMITS } from "@/lib/limits";

type CompareOutcome =
  "improved" | "refined" | "both_answers_displayed" | "failed" | "cancelled";

export function chargesCompareTurn(outcome: CompareOutcome) {
  return outcome === "both_answers_displayed";
}

export function getCompareTurnStatus(used: number, surveySubmitted: boolean) {
  const { freeTurns, surveyBonusTurns } = LIMITS.compare;
  const allowance = freeTurns + (surveySubmitted ? surveyBonusTurns : 0);
  return { used, allowance, remaining: Math.max(0, allowance - used) };
}

export function shouldShowCompareSurvey(
  source: CompareSurvey["source"],
  used: number,
  surveySubmitted: boolean,
) {
  return (
    !surveySubmitted &&
    (source !== "turn_limit" ||
      getCompareTurnStatus(used, false).remaining === 0)
  );
}
