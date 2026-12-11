# PostgreSQL 검증

격리된 빈 PostgreSQL 17 데이터베이스와 `psql`을 준비한다. 테스트 스키마와 역할을 만들 수 있는 계정으로 표준 PostgreSQL 연결 변수(`PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE`)를 설정한 뒤 아래 명령을 실행한다.

```bash
bash supabase/tests/verify_postgres.sh
```

검증은 마이그레이션을 적용하고 집계 뷰, 역할별 읽기 및 쓰기 제한, 이용권·설문·예산 처리를 확인한다. `pg_bootstrap.sql`은 Supabase 역할과 `auth.users`를 재현하는 테스트 전용 파일이다.

익명 역할과 인증 사용자 역할의 비공개 테이블 및 뷰 조회는 권한 오류 또는 0행을 반환해야 한다. `rls_revoke.sql`에 권한 단언이 있으며, Vitest의 `migration-rls.test.ts`에는 접근 권한 회수와 `security_invoker` 정의를 확인하는 정적 검사가 있다.
