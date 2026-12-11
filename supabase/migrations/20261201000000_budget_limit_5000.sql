-- 베타 AI 예산을 실제 충전액($5)에 맞춰 5,000원으로 낮춘다.
-- 처음 계획한 10,000원 대신 5,000원만 넣었다. $5는 코드 기본 환율(1,400원)로 약 7,000원이라
-- 5,000원 한도는 실제 잔액보다 먼저 멈추는 보수적 상한이다.
update public.budget_state
   set limit_krw = 5000
 where id = 1;

alter table public.budget_state alter column limit_krw set default 5000;
