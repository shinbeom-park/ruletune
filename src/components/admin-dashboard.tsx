"use client";

import { useEffect, useMemo, useState } from "react";

import {
  decisionTotal,
  EMPTY_AUDIENCE,
  EMPTY_DECISIONS,
  formatRate,
  funnelSteps,
  improveChoiceRate,
  rate,
  starsAverage,
  type AudienceTotals,
  type DailyComparisons,
  type DecisionCounts,
} from "@/lib/admin-metrics";
import { COPY } from "@/lib/copy";
import { getOrCreateSessionId } from "@/lib/draft-storage";

type CompareDashboard = {
  audience: AudienceTotals;
  daily: DailyComparisons[];
  stars: number[];
  decisions: DecisionCounts;
  complete: boolean;
};

type Metrics = {
  from: string;
  to: string;
  funnel: Record<string, unknown>[];
  value: Record<string, unknown>[];
  budgetDaily: Record<string, unknown>[];
  budget: Record<string, unknown> | null;
  totals: Record<string, unknown>;
  ledgerCompletions: number;
  launchAlertUniqueTotal: number;
  adminAccess: Record<string, unknown>[];
  blockReasons: Record<string, unknown>[];
  compare: CompareDashboard | null;
  error?: string;
};

const PRESETS = [
  { days: 7, label: "7일" },
  { days: 14, label: "14일" },
  { days: 30, label: "30일" },
] as const;

const DECISION_LABELS: [keyof DecisionCounts, string][] = [
  ["improve", "개선 지침 쓰기"],
  ["keep", "기존 지침 유지"],
  ["refine", "개선 지침 보완하기"],
  ["new_question", "다른 질문으로 비교하기"],
];

function todaySeoul() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(
    new Date(),
  );
}

function addDays(isoDate: string, days: number) {
  const [year, month, day] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days))
    .toISOString()
    .slice(0, 10);
}

function shortDay(isoDate: string) {
  const [, month, day] = isoDate.split("-").map(Number);
  return `${month}.${day}`;
}

function won(value: unknown) {
  return `${Number(value ?? 0).toLocaleString("ko-KR")}원`;
}

export function AdminDashboard() {
  const today = useMemo(() => todaySeoul(), []);
  const [from, setFrom] = useState(addDays(today, -13));
  const [to, setTo] = useState(today);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (from > to) return;
    const sessionId = getOrCreateSessionId();
    let active = true;
    void fetch(
      `/api/admin/metrics?from=${from}&to=${to}&session_id=${sessionId}`,
    )
      .then(async (response) => {
        const data = await response.json();
        if (!active) return;
        if (!response.ok) {
          setFailure(String(data.error ?? "denied"));
          return;
        }
        setFailure(null);
        setMetrics(data);
      })
      .catch(() => active && setFailure("network"))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [from, to]);

  function choosePreset(days: number) {
    setLoading(true);
    setFrom(addDays(today, -(days - 1)));
    setTo(today);
  }

  const activePreset =
    to === today
      ? PRESETS.find((preset) => addDays(today, -(preset.days - 1)) === from)
      : undefined;

  if (failure === "unauthenticated" || failure === "not_allowlisted") {
    return (
      <Shell>
        <h1 className="ad-title">운영 대시보드</h1>
        <p className="ad-lead">이 화면을 열 수 없어요.</p>
      </Shell>
    );
  }

  const compare = metrics?.compare ?? null;
  const audience = compare?.audience ?? EMPTY_AUDIENCE;
  const decisions = compare?.decisions ?? EMPTY_DECISIONS;
  const stars = compare?.stars ?? [0, 0, 0, 0, 0];
  const daily = compare?.daily ?? [];
  const budget = metrics?.budget ?? {};

  return (
    <Shell>
      <header className="ad-header">
        <div>
          <p className="ad-eyebrow">RuleTune</p>
          <h1 className="ad-title">운영 대시보드</h1>
          <p className="ad-lead">{COPY.adminPrivacy}</p>
        </div>
        <div className="ad-filters" role="group" aria-label="기간">
          {PRESETS.map((preset) => (
            <button
              key={preset.days}
              type="button"
              className="ad-chip"
              aria-pressed={activePreset?.days === preset.days}
              onClick={() => choosePreset(preset.days)}
            >
              최근 {preset.label}
            </button>
          ))}
          <label className="ad-date">
            <span>시작</span>
            <input
              type="date"
              value={from}
              max={to}
              onChange={(event) => {
                setLoading(true);
                setFrom(event.target.value);
              }}
            />
          </label>
          <label className="ad-date">
            <span>끝</span>
            <input
              type="date"
              value={to}
              min={from}
              max={today}
              onChange={(event) => {
                setLoading(true);
                setTo(event.target.value);
              }}
            />
          </label>
        </div>
      </header>

      <p className="ad-status" role="status" aria-live="polite">
        {failure
          ? "지표를 불러오지 못했어요. 잠시 뒤 새로고침해 주세요."
          : loading
            ? "불러오는 중이에요."
            : compare && !compare.complete
              ? "일부 지표를 불러오지 못해 0으로 표시한 칸이 있어요."
              : !compare
                ? "비교 기능이 꺼진 환경이라 비교 지표는 비어 있어요."
                : ""}
      </p>

      <section aria-labelledby="kpi-title" className="ad-section">
        <div className="ad-sectionHead">
          <h2 id="kpi-title" className="ad-h2">
            핵심 지표
          </h2>
          <span className="ad-scope">누적 · 관리자 계정 제외</span>
        </div>
        <div className="ad-kpis">
          <Kpi
            label="베타 가입"
            value={`${audience.joined}명`}
            detail="비교 화면에서 로그인한 사람"
          />
          <Kpi
            label="첫 비교 도달률"
            value={formatRate(rate(audience.compared, audience.joined))}
            detail={`첫 비교 ${audience.compared} ÷ 가입 ${audience.joined}`}
          />
          <Kpi
            label="비교 후 복사율"
            value={formatRate(rate(audience.copied, audience.compared))}
            detail={`복사 ${audience.copied} ÷ 첫 비교 ${audience.compared}`}
            primary
          />
          <Kpi
            label="개선 지침 선택률"
            value={formatRate(improveChoiceRate(decisions))}
            detail={`개선 ${decisions.improve} ÷ (개선 ${decisions.improve} + 유지 ${decisions.keep}) · 기간`}
          />
          <Kpi
            label="평균 만족도"
            value={
              audience.average == null
                ? "—"
                : `${audience.average.toFixed(1)}점`
            }
            detail={`5점 만점 · 응답 ${audience.ratings}명`}
          />
          <Kpi
            label="소식 받기 동의율"
            value={formatRate(rate(audience.alerts, audience.joined))}
            detail={`동의 ${audience.alerts} ÷ 가입 ${audience.joined}`}
          />
        </div>
      </section>

      <div className="ad-grid">
        <section aria-labelledby="funnel-title" className="ad-card">
          <div className="ad-sectionHead">
            <h2 id="funnel-title" className="ad-h2">
              이용 단계
            </h2>
            <span className="ad-scope">누적</span>
          </div>
          <Funnel totals={audience} />
        </section>

        <section aria-labelledby="daily-title" className="ad-card">
          <div className="ad-sectionHead">
            <h2 id="daily-title" className="ad-h2">
              일자별 비교 수
            </h2>
            <span className="ad-scope">
              {shortDay(from)}~{shortDay(to)}
            </span>
          </div>
          <Daily rows={daily} />
        </section>

        <section aria-labelledby="decision-title" className="ad-card">
          <div className="ad-sectionHead">
            <h2 id="decision-title" className="ad-h2">
              비교 뒤 고른 지침
            </h2>
            <span className="ad-scope">기간 · 관리자 사용 포함</span>
          </div>
          <Bars
            label="비교 뒤 고른 지침"
            rows={DECISION_LABELS.map(([key, text]) => ({
              label: text,
              value: decisions[key],
            }))}
            total={decisionTotal(decisions)}
            empty="아직 고른 기록이 없어요. 12월 1일 배포부터 쌓여요."
          />
        </section>

        <section aria-labelledby="stars-title" className="ad-card">
          <div className="ad-sectionHead">
            <h2 id="stars-title" className="ad-h2">
              만족도 분포
            </h2>
            <span className="ad-scope">
              누적 · 평균{" "}
              {(audience.average ?? starsAverage(stars))?.toFixed(1) ?? "—"}점
            </span>
          </div>
          <Bars
            label="만족도 분포"
            rows={[5, 4, 3, 2, 1].map((score) => ({
              label: `${score}점`,
              value: stars[score - 1] ?? 0,
            }))}
            total={stars.reduce((sum, value) => sum + value, 0)}
            empty="아직 설문 응답이 없어요."
          />
        </section>
      </div>

      <section aria-labelledby="budget-title" className="ad-card ad-section">
        <div className="ad-sectionHead">
          <h2 id="budget-title" className="ad-h2">
            AI 예산
          </h2>
          <Status
            ok={!budget.hard_stop_active}
            text={budget.hard_stop_active ? "호출 차단 중" : "정상 운영 중"}
          />
        </div>
        <Budget budget={budget} />
      </section>

      {metrics && <Legacy metrics={metrics} />}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="dl-root ad-root" data-theme="dark">
      <main className="ad-main">{children}</main>
    </div>
  );
}

function Kpi({
  label,
  value,
  detail,
  primary,
}: {
  label: string;
  value: string;
  detail: string;
  primary?: boolean;
}) {
  return (
    <div className="ad-kpi" data-primary={primary || undefined}>
      <p className="ad-kpiLabel">{label}</p>
      <p className="ad-kpiValue">{value}</p>
      <p className="ad-kpiDetail">
        {value === "—" ? "아직 계산할 데이터가 없어요 · " : ""}
        {detail}
      </p>
    </div>
  );
}

function Funnel({ totals }: { totals: AudienceTotals }) {
  const steps = funnelSteps(totals);
  const top = Math.max(steps[0]?.count ?? 0, 1);
  return (
    <ol className="ad-funnel">
      {steps.map((step) => (
        <li key={step.key}>
          <div className="ad-funnelHead">
            <span>{step.label}</span>
            <span className="ad-num">{step.count}명</span>
          </div>
          <div
            className="ad-track"
            role="img"
            aria-label={`${step.label} ${step.count}명, 가입 대비 ${formatRate(step.ofTop)}`}
          >
            <span
              className="ad-fill"
              style={{ width: `${(step.count / top) * 100}%` }}
            />
          </div>
          <p className="ad-funnelMeta">
            가입 대비 {formatRate(step.ofTop)}
            {step.fromPrevious !== null &&
              ` · 앞 단계에서 ${formatRate(step.fromPrevious)} 넘어옴`}
          </p>
        </li>
      ))}
    </ol>
  );
}

function Daily({ rows }: { rows: DailyComparisons[] }) {
  const total = rows.reduce((sum, row) => sum + row.comparisons, 0);
  const max = Math.max(...rows.map((row) => row.comparisons), 1);
  const peak = rows.reduce<DailyComparisons | null>(
    (best, row) =>
      row.comparisons > 0 && (!best || row.comparisons > best.comparisons)
        ? row
        : best,
    null,
  );
  const labelEvery = Math.ceil(rows.length / 7);
  return (
    <>
      <p className="ad-summary">
        합계 <strong className="ad-num">{total}회</strong> · 하루 평균{" "}
        {rows.length ? (total / rows.length).toFixed(1) : "0"}회
        {peak &&
          ` · 가장 많은 날 ${shortDay(peak.day)} (${peak.comparisons}회)`}
      </p>
      {total === 0 && (
        <p className="ad-empty">이 기간에 확정된 비교가 없어요.</p>
      )}
      <div
        className="ad-columns"
        role="img"
        aria-label={`일자별 비교 수, 합계 ${total}회`}
      >
        {rows.map((row, index) => (
          <div key={row.day} className="ad-column">
            <div className="ad-columnPlot">
              <span
                className="ad-columnBar"
                tabIndex={0}
                style={{
                  height: `${row.comparisons ? Math.max((row.comparisons / max) * 100, 4) : 0}%`,
                }}
                aria-label={`${row.day} 비교 ${row.comparisons}회, 이용자 ${row.users}명`}
              />
              <span className="ad-tip" aria-hidden="true">
                {shortDay(row.day)} · 비교 {row.comparisons}회 · {row.users}명
              </span>
            </div>
            <span className="ad-columnLabel" aria-hidden="true">
              {index % labelEvery === 0 ||
              (index === rows.length - 1 &&
                index % labelEvery >= Math.max(2, labelEvery / 2))
                ? shortDay(row.day)
                : ""}
            </span>
          </div>
        ))}
      </div>
      <details className="ad-tableToggle">
        <summary>표로 보기</summary>
        <table className="ad-table">
          <thead>
            <tr>
              <th scope="col">날짜</th>
              <th scope="col">비교 수</th>
              <th scope="col">이용자</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.day}>
                <th scope="row">{row.day}</th>
                <td>{row.comparisons}</td>
                <td>{row.users}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );
}

function Bars({
  label,
  rows,
  total,
  empty,
}: {
  label: string;
  rows: { label: string; value: number }[];
  total: number;
  empty: string;
}) {
  const max = Math.max(...rows.map((row) => row.value), 1);
  return (
    <>
      {total === 0 && <p className="ad-empty">{empty}</p>}
      <ul className="ad-bars" aria-label={label}>
        {rows.map((row) => (
          <li key={row.label}>
            <span className="ad-barLabel">{row.label}</span>
            <span className="ad-track" aria-hidden="true">
              <span
                className="ad-fill"
                style={{ width: `${(row.value / max) * 100}%` }}
              />
            </span>
            <span className="ad-num ad-barValue">
              {row.value}
              <span className="ad-barShare">
                {formatRate(rate(row.value, total))}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Status({ ok, text }: { ok: boolean; text: string }) {
  return (
    <span className="ad-statusChip" data-ok={ok || undefined}>
      <span aria-hidden="true">{ok ? "●" : "▲"}</span>
      {text}
    </span>
  );
}

function Budget({ budget }: { budget: Record<string, unknown> }) {
  const limit = Number(budget.limit_krw ?? 0);
  const spent = Number(budget.spent_krw ?? 0);
  const reserved = Number(budget.reserved_krw ?? 0);
  const remaining = Number(
    budget.remaining_krw ?? Math.max(limit - spent - reserved, 0),
  );
  const pct = (value: number) => (limit > 0 ? (value / limit) * 100 : 0);
  const afterStop = Number(budget.calls_after_stop ?? 0);
  return (
    <>
      <p className="ad-summary">
        <strong className="ad-num">{won(spent)}</strong> 사용 · 한도{" "}
        {won(limit)}의 {formatRate(rate(spent, limit))}
      </p>
      <div
        className="ad-meter"
        role="img"
        aria-label={`예산 한도 ${won(limit)} 중 사용 ${won(spent)}, 진행 중 예약 ${won(reserved)}, 남음 ${won(remaining)}`}
      >
        <span className="ad-meterSpent" style={{ width: `${pct(spent)}%` }} />
        <span
          className="ad-meterReserved"
          style={{ width: `${pct(reserved)}%` }}
        />
      </div>
      <dl className="ad-budgetList">
        <div>
          <dt>
            <span className="ad-key ad-keySpent" aria-hidden="true" />
            확정 사용
          </dt>
          <dd className="ad-num">{won(spent)}</dd>
        </div>
        <div>
          <dt>
            <span className="ad-key ad-keyReserved" aria-hidden="true" />
            진행 중 예약
          </dt>
          <dd className="ad-num">{won(reserved)}</dd>
        </div>
        <div>
          <dt>
            <span className="ad-key" aria-hidden="true" />
            남은 예산
          </dt>
          <dd className="ad-num">{won(remaining)}</dd>
        </div>
        <div>
          <dt>차단 뒤 AI 호출</dt>
          <dd className="ad-num" data-alert={afterStop > 0 || undefined}>
            {afterStop}회
          </dd>
        </div>
      </dl>
    </>
  );
}

function Legacy({ metrics }: { metrics: Metrics }) {
  const funnel = metrics.totals ?? metrics.funnel[0] ?? {};
  const budget = metrics.budget ?? {};
  const eventCompleted = Number(
    funnel.completed_count ?? metrics.ledgerCompletions,
  );
  const mismatch = eventCompleted !== metrics.ledgerCompletions;
  return (
    <details className="ad-card ad-section ad-legacy">
      <summary>
        <span className="ad-h2">출시 전 질문 카드 지표</span>
        <span className="ad-scope">
          지금은 비교 화면이 주 서비스라 접어 두었어요
        </span>
      </summary>
      <p className="ad-summary">
        전송 {String(funnel.submit_clicked_count ?? 0)} → 확인{" "}
        {String(funnel.confirm_sent_count ?? 0)} → 접수{" "}
        {String(funnel.job_submitted_count ?? 0)} → 생성{" "}
        {String(funnel.generate_requested_count ?? 0)} → 완료{" "}
        {metrics.ledgerCompletions} · 실패 {String(funnel.failed_count ?? 0)}
      </p>
      <Table title="일자별 퍼널" rows={metrics.funnel} />
      <Table title="일자별 가치 신호" rows={metrics.value} />
      <Table title="일자별 예산·한도" rows={metrics.budgetDaily} />
      <Table title="차단 사유" rows={metrics.blockReasons ?? []} />
      <Table
        title="원장 대조"
        rows={[
          {
            completions_events: eventCompleted,
            completions_ledger: metrics.ledgerCompletions,
            spent_krw: budget.spent_krw ?? 0,
            mismatch,
          },
        ]}
      />
      <Table
        title="운영자 접근"
        rows={(metrics.adminAccess ?? []).map((row) => ({
          occurred_at: row.occurred_at ?? row.occurredAt,
          access: (row.props as Record<string, unknown> | undefined)?.access,
          reason: (row.props as Record<string, unknown> | undefined)?.reason,
          user_id: row.user_id,
        }))}
      />
    </details>
  );
}

function Table({
  title,
  rows,
}: {
  title: string;
  rows: Record<string, unknown>[];
}) {
  return (
    <section className="ad-legacyTable">
      <h3 className="ad-h3">{title}</h3>
      {rows.length === 0 ? (
        <p className="ad-empty">이 구간에 행이 없어요.</p>
      ) : (
        <div className="ad-scroll">
          <table className="ad-table">
            <thead>
              <tr>
                {Object.keys(rows[0]).map((key) => (
                  <th key={key} scope="col">
                    {key}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={index}>
                  {Object.keys(rows[0]).map((key) => (
                    <td key={key}>{formatCell(row[key])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function formatCell(value: unknown) {
  if (value == null) return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}
