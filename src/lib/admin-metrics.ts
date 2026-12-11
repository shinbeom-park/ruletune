/** 관리자 대시보드에서 쓰는 계산. 화면과 테스트가 같은 식을 쓴다. */

export type AudienceTotals = {
  joined: number;
  submitted: number;
  compared: number;
  copied: number;
  alerts: number;
  ratings: number;
  average: number | null;
};

export type DecisionCounts = {
  keep: number;
  improve: number;
  refine: number;
  new_question: number;
};

export type DailyComparisons = {
  day: string;
  comparisons: number;
  users: number;
};

export const EMPTY_AUDIENCE: AudienceTotals = {
  joined: 0,
  submitted: 0,
  compared: 0,
  copied: 0,
  alerts: 0,
  ratings: 0,
  average: null,
};

export const EMPTY_DECISIONS: DecisionCounts = {
  keep: 0,
  improve: 0,
  refine: 0,
  new_question: 0,
};

/** 분모가 0이면 비율을 만들지 않는다(0%와 「아직 없음」을 구분). */
export function rate(numerator: number, denominator: number): number | null {
  if (!Number.isFinite(denominator) || denominator <= 0) return null;
  return numerator / denominator;
}

export function formatRate(value: number | null): string {
  if (value == null) return "—";
  return `${Math.round(value * 100)}%`;
}

type FunnelStep = {
  key: keyof AudienceTotals;
  label: string;
  count: number;
  /** 첫 단계 대비 비율 */
  ofTop: number | null;
  /** 바로 앞 단계 대비 비율. 첫 단계는 null */
  fromPrevious: number | null;
};

const FUNNEL: { key: keyof AudienceTotals; label: string }[] = [
  { key: "joined", label: "진입(로그인)" },
  { key: "submitted", label: "지침 제출" },
  { key: "compared", label: "첫 비교" },
  { key: "copied", label: "비교 후 복사" },
];

export function funnelSteps(totals: AudienceTotals): FunnelStep[] {
  const top = Number(totals.joined) || 0;
  return FUNNEL.map((step, index) => {
    const count = Number(totals[step.key]) || 0;
    const previous =
      index === 0 ? null : Number(totals[FUNNEL[index - 1].key]) || 0;
    return {
      key: step.key,
      label: step.label,
      count,
      ofTop: rate(count, top),
      fromPrevious: previous == null ? null : rate(count, previous),
    };
  });
}

/** 개선 지침 선택률 = 개선 지침 쓰기 / (기존 유지 + 개선 지침 쓰기). 보완·다른 질문은 결정 보류로 본다. */
export function improveChoiceRate(decisions: DecisionCounts): number | null {
  return rate(decisions.improve, decisions.keep + decisions.improve);
}

export function decisionTotal(decisions: DecisionCounts): number {
  return (
    decisions.keep +
    decisions.improve +
    decisions.refine +
    decisions.new_question
  );
}

/** 별점 1~5 개수로 평균을 낸다. 응답이 없으면 null. */
export function starsAverage(stars: readonly number[]): number | null {
  const count = stars.reduce((sum, value) => sum + value, 0);
  if (count === 0) return null;
  const total = stars.reduce(
    (sum, value, index) => sum + value * (index + 1),
    0,
  );
  return Math.round((total / count) * 100) / 100;
}

function shiftDay(isoDate: string, days: number) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

/** from~to(포함) 모든 날짜를 채운다. 값이 없는 날은 0. 최대 92일. */
export function fillDays(
  from: string,
  to: string,
  rows: readonly DailyComparisons[],
): DailyComparisons[] {
  const byDay = new Map(rows.map((row) => [row.day, row]));
  const result: DailyComparisons[] = [];
  let day = from;
  while (day <= to && result.length < 92) {
    result.push(byDay.get(day) ?? { day, comparisons: 0, users: 0 });
    day = shiftDay(day, 1);
  }
  return result;
}

/** 서울 날짜(YYYY-MM-DD)로 바꾼다. */
function seoulDay(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

/** 확정된 비교 기록을 날짜별 비교 수와 이용자 수로 묶는다. */
export function groupComparisons(
  turns: readonly { user_id: string; finalized_at: string }[],
): DailyComparisons[] {
  const days = new Map<string, { comparisons: number; users: Set<string> }>();
  for (const turn of turns) {
    const day = seoulDay(turn.finalized_at);
    const entry = days.get(day) ?? { comparisons: 0, users: new Set<string>() };
    entry.comparisons += 1;
    entry.users.add(turn.user_id);
    days.set(day, entry);
  }
  return [...days.entries()]
    .map(([day, entry]) => ({
      day,
      comparisons: entry.comparisons,
      users: entry.users.size,
    }))
    .sort((a, b) => a.day.localeCompare(b.day));
}

export function countDecisions(
  rows: readonly { props: Record<string, unknown> | null }[],
): DecisionCounts {
  const counts = { ...EMPTY_DECISIONS };
  for (const row of rows) {
    const choice = row.props?.choice;
    if (
      choice === "keep" ||
      choice === "improve" ||
      choice === "refine" ||
      choice === "new_question"
    )
      counts[choice] += 1;
  }
  return counts;
}

export function countStars(rows: readonly { stars: number }[]): number[] {
  const stars = [0, 0, 0, 0, 0];
  for (const row of rows) {
    if (Number.isInteger(row.stars) && row.stars >= 1 && row.stars <= 5)
      stars[row.stars - 1] += 1;
  }
  return stars;
}
