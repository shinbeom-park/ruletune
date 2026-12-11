# RuleTune

예전에 써 둔 AI 맞춤 지침을 최신 모델에 맞게 진단해 고치고, 같은 질문의 두 답변으로 비교하는 웹앱입니다.

[RuleTune에서 맞춤 지침 비교하기](https://ruletune.vercel.app/compare)

## 프로젝트 목표

작업 지시서와 AI 코딩 에이전트로 기획, 구현, 배포, 출시 뒤 개선까지 한 사이클을 완주하는 것을 목표로 했습니다.<br>
Next.js, Supabase, Vercel, GitHub를 연결해 실제 운영 환경에 배포했고, 시장 검증과 사용자 확보는 범위에서 제외했습니다.

<p align="center"><img src="docs/images/landing.png" alt="RuleTune 첫 화면" width="70%"></p>

## 주요 기능

- **지침 진단과 개선** — 변경 내역을 지킨 것, 다듬은 것, 덜어 낸 것으로 설명합니다. 유지하려는 원문을 선택해 개선본을 다시 만들 수 있습니다.
- **지원 대상 6종** — ChatGPT, Codex, Claude, Claude Code의 개인 지침과 프로젝트 지침 파일 AGENTS.md, CLAUDE.md를 지원합니다.
- **두 답변 비교** — 같은 질문에 기존 지침과 개선 지침을 각각 적용합니다. 비교 답변은 OpenAI API로 생성한 미리보기입니다.
- **지침 선택과 적용** — 비교한 뒤 사용할 지침을 고르고, 개선 지침을 복사해 대상별 적용 안내를 확인합니다.
- **보호 장치** — 브라우저에서 민감정보 9종을 자동으로 가리고, 서버에서 입력을 다시 검사한 뒤 모델 호출을 허용합니다. AI 사용에는 누적 예산 상한을 적용합니다.

## 기술 스택

| 영역 | 기술 |
| --- | --- |
| 웹 | Next.js, React, TypeScript, Tailwind CSS |
| 인증·데이터 | Supabase Auth, PostgreSQL |
| 모델 | OpenAI API |
| 서비스 호스팅 | Vercel |
| 검증 | Vitest, Playwright |

## 개발 방식과 출시 이력

[작업 지시서](tasks/)에 목표와 범위, 수락 기준을 정의하고 AI 코딩 에이전트에 구현을 맡겼습니다. 구현 결과는 미리보기 환경에서 수락 기준에 따라 검증한 뒤 병합했습니다. 작업 지시서는 작성 당시의 목표와 수락 기준을 기록합니다. [지침 진단 설계](docs/upgrade-engine.md)에서 분류 기준과 대상별 형식의 근거를 확인할 수 있습니다.

| 버전 | 출시일 | 주요 변경 |
| --- | --- | --- |
| v1 | 2026-11-28 | 맞춤 지침 개선 및 두 답변 비교 출시 |
| v2 | 2026-12-01 | Claude 지원 및 비교 결과의 가독성 개선 |
| v3 | 2026-12-06 | 문장별 지침 진단 및 비교 대상 6종 지원 |

## 로컬 실행

Node.js 22와 `package.json`에 지정된 pnpm을 사용합니다.

```bash
pnpm install --frozen-lockfile
cp .env.example .env.local
pnpm dev
```

첫 주소는 [비교 화면](http://localhost:3000/compare)으로 이동합니다. `.env.example`의 기본값으로 로그인 전 첫 화면을 확인할 수 있습니다. 로그인과 비교 기능을 사용하려면 Supabase Auth, 비교 스키마, OpenAI API를 연결하고 자리표시 값을 실제 값으로 바꿉니다. 연동을 검증할 때는 별도의 개발용 프로젝트와 자격 증명을 사용하고, SQL은 [마이그레이션 안내](supabase/migrations/README.md)를 따릅니다.

운영 화면은 [서비스 주소](https://ruletune.vercel.app/compare)와 [README 화면 이미지](docs/images/landing.png)에서 확인할 수 있습니다.

### 환경 변수

로컬 값은 `.env.local`에 설정합니다. `NEXT_PUBLIC_` 변수는 브라우저에 노출됩니다.

| 이름 | 용도 | 값 |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase 프로젝트 URL | 로컬 미리 보기 기본값 `http://127.0.0.1:54321` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase 공개 키 | 로컬 미리 보기 기본값 `local-preview` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | 공개 키 대체 변수 | |
| `NEXT_PUBLIC_PREVIEW_HOST_SUFFIX` | 로그인 복귀를 허용할 미리보기 호스트 접미사 | |
| `SUPABASE_SERVICE_ROLE_KEY` | 서버 전용 데이터 접근 키 | |
| `OPENAI_API_KEY` | 서버 전용 OpenAI API 키 | |
| `OPENAI_MODEL` | 생성 모델 ID | |
| `OPENAI_INPUT_USD_PER_MTOK` | 입력 토큰 100만 개당 USD 단가 | |
| `OPENAI_OUTPUT_USD_PER_MTOK` | 출력 토큰 100만 개당 USD 단가 | |
| `USD_KRW` | 예산 계산에 쓰는 원·달러 환산율 | |
| `ADMIN_EMAILS` | 관리자 이메일 허용 목록 | |
| `CRON_SECRET` | 데이터 파기 API의 서버 전용 인증값 | |
| `BUDGET_KRW` | AI 사용 예산 상한 설정값 | |
| `ALLOW_MOCK` | 로컬·CI 검증용 모의 경로 허용 | |
| `RULETUNE_COMPARE_ENABLED` | 실제 비교 화면과 API 활성화 | 기본값 `1` |
| `RULETUNE_PRIVACY_URL` | 공개 개인정보 처리방침 URL | |
| `RULETUNE_PRIVACY_OPERATOR` | 개인정보 처리방침에 표시할 책임자 | |
| `RULETUNE_PRIVACY_CONTACT_EMAIL` | 개인정보 문의 이메일 | |
| `RULETUNE_PRIVACY_EFFECTIVE_DATE` | 개인정보 처리방침 시행일 | |

미리보기 접미사는 스킴과 선행 하이픈을 제외한 호스트 일부입니다. 예를 들어 미리보기 호스트가 `ruletune-branch-preview.example.test`라면 `preview.example.test`를 지정합니다. 로그인 공급자의 복귀 URL에도 해당 환경의 `/api/auth/callback`을 등록합니다.

## 검증

단위 테스트 140개는 진단과 비교, 가림 처리, 인증 복귀, 이용권과 예산 정산을 검증합니다. 브라우저 테스트 1개는 첫 주소에서 비교 화면으로 이동하는 동작을 확인합니다.

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

[PostgreSQL 검증](supabase/tests/README.md)은 격리된 테스트 데이터베이스에 마이그레이션을 적용하고 역할별 접근 권한을 확인합니다.
