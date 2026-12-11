/**
 * UI 안내와 서버 검증에서 공유하는 사용 한도.
 * UI 카운터도 이 값을 사용한다.
 */
export const LIMITS = {
  maxOriginalChars: 12_000,
  maxOtherInputChars: 500,
  compare: {
    capacity: 10,
    freeTurns: 3,
    internalFreeTurns: 5,
    surveyBonusTurns: 5,
    /** 실제 충전액 $5에 맞춘 운영 예산(원). DB budget_state.limit_krw와 같게 둔다. */
    budgetHardStopKrw: 5_000,
  },
  maxNewSubmissionsPer24h: 3,
  queueReservationMinutes: 30,
  maxAiCallsPerJob: 4,
  aiCalls: {
    analysisAndFinal: 2,
    followUpExplanation: 1,
    retry: 1,
  },
  maxInProgressJobsPerAccount: 1,
  credits: {
    signupGrant: 1,
    renewalAfterFirstSuccessMonths: 1,
    timezone: "Asia/Seoul",
    /** 첫 성공일과 같은 날짜가 없으면 해당 월의 말일 */
    endOfMonthIfNoSameDay: true,
    betaMaxTotal: 2,
  },
  aiBudgetHardStopKrw: 5_000,
  deletionPurgeDays: 30,
  /**
   * 제공자 호출 1회당 예약액(원). 실제 정산은 사용량 또는 이 추정치.
   * 공개 토큰 단가는 배포 환경에서 바뀔 수 있어 한도 검사의 보수적 상한으로만 쓴다.
   */
  aiCallEstimateKrw: {
    analysis: 80,
    generate: 120,
    explain: 60,
    retry: 120,
  },
  /**
   * AI 라우트가 응답을 돌려주기 전에 제공자 호출(45초)과 실패 로그를 마칠 시간.
   * Hobby 함수 한도는 60초라 그 안에 둔다.
   */
  aiRouteMaxDurationSeconds: 60,
} as const;
