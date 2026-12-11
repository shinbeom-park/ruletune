# 016. 비교 관리자 대시보드

> 현재 저장소에서는 제거된 출시 전 시안: 질문 카드 및 디자인 미리보기 화면. 이 문서의 비교 기능·운영 데이터 계약은 해당 기능의 개발 기록이다.

## 목표

관리자 화면(/admin)을 비교 화면(/compare) 중심의 운영 대시보드로 바꾼다. 데이터가 없어도 모든 지표의 계산식이 화면에 보이게 한다.

## 배경

기존 지표는 질문 카드 흐름을 중심으로 구성되어 비교 흐름의 전환율과 지침 선택 결과를 확인하기 어려웠다.

범위는 지표 조회·표시와 5,000원 예산 상한의 일치 여부다. 스키마, 인증과 차감 로직, 의존성, 색상 팔레트는 범위에서 제외한다.

## 수락 기준

- 관리자로 /admin을 열면 핵심 지표 6칸(베타 가입, 첫 비교 도달률, 비교 후 복사율, 개선 지침 선택률, 평균 만족도, 소식 받기 동의율)이 보인다. 각 칸 아래에 분자 ÷ 분모가 보인다.
- 분모가 0이면 비율 대신 「—」와 「아직 계산할 데이터가 없어요」가 보인다(0%와 구분).
- 이용 단계(진입 → 지침 제출 → 첫 비교 → 비교 후 복사)를 막대로 보여 주고 가입 대비·앞 단계 대비 비율을 함께 쓴다.
- 일자별 비교 수를 세로 막대로 보여 준다. 막대에 마우스를 올리거나 포커스하면 날짜·비교 수·이용자 수가 보인다. 「표로 보기」로 같은 값을 표로 볼 수 있다.
- 비교 뒤 고른 지침(4가지)과 만족도 분포(1~5점)를 막대로 보여 준다.
- AI 예산을 사용·예약·남음 막대와 상태 표시(색과 글자 함께)로 보여 준다.
- 기존 질문 카드 흐름 지표와 원장 대조, 운영자 접근 기록은 접은 영역에 남긴다.
- 7일·14일·30일 버튼과 날짜 입력으로 기간을 바꿀 수 있다.
- 로그인하지 않았거나 관리자 목록에 없으면 이유와 「비교 화면에서 Google로 로그인하기」 링크가 보인다.
- 지표 응답에는 맞춤 지침·답변·설문 서술 본문이 없다(개수, 별점, 시각만 읽는다).
- 관리자 계정의 비교·설문은 지표에서 뺀다. `compare_decision` 이벤트는 계정 이메일이 없어 뺄 수 없으므로 화면에 「관리자 사용 포함」이라고 쓴다.

## 구현 범위

- `src/app/admin/page.tsx`, `src/components/admin-dashboard.tsx`, `src/components/admin/admin.css`
- `src/app/api/admin/metrics/route.ts` (응답에 `compare` 추가, 시작일이 끝일보다 늦으면 400)
- `src/server/compare/dashboard.ts` (서비스 롤로 compare_turns·compare_surveys·events를 읽기만 한다)
- `src/lib/admin-metrics.ts` (비율·단계·날짜 채우기 계산)
- `src/lib/copy.ts` (`adminPrivacy` 해요체)
- `tests/unit/admin-metrics.test.ts`

## 범위 제한

- 인증, `credit_ledger`, `budget_reservations`, RLS, 마스킹, 삭제 파기 관련 구현
- `supabase/migrations`
- `.env` 및 비밀값

## 테스트 명령

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

## 설계 결정

- 색은 design.css의 dl 토큰(강조색, 상태색)만 쓴다. 차트는 단일 계열이라 범주 팔레트가 필요 없다.
- AI 예산 상한을 DB와 코드에서 5,000원으로 일치시킨다. 비교 예산 예약은 두 상한 중 작은 값을 적용하므로 한 경로에만 값을 설정하면 의도한 한도를 보장할 수 없다.
  - 실제 상한은 `reserve_compare_budget`에서 `least(budget_state.limit_krw, LIMITS.compare.budgetHardStopKrw)`로 정해진다.
  - `budget_state.limit_krw`를 5,000원으로 바꾸는 마이그레이션 `20261201000000_budget_limit_5000.sql`, 코드 상수 두 개(`compare.budgetHardStopKrw`, `aiBudgetHardStopKrw`)와 환경변수 `BUDGET_KRW`를 모두 5,000으로 맞춘다.
  - 비용 계산은 토큰 수를 백만 단위로 환산한 뒤 USD 단가와 원·달러 환산율을 곱한다. 결과를 올림하고 호출당 최소 1원을 적용한다.
