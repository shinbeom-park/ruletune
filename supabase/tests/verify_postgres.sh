#!/usr/bin/env bash
# Apply stage3 migrations on a local/CI Postgres and verify views + REVOKE.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
export PGPORT="${PGPORT:-5432}"
export PGUSER="${PGUSER:-postgres}"
export PGDATABASE="${PGDATABASE:-postgres}"
# CI sets PGHOST=localhost. Local peer auth uses the unix socket when unset.

psql_cmd() {
  psql -v ON_ERROR_STOP=1 "$@"
}

echo "== Postgres version =="
psql_cmd -c "show server_version;"

echo "== Bootstrap roles + auth stub =="
psql_cmd -f "$ROOT/supabase/tests/pg_bootstrap.sql"

echo "== Apply 20261125000000_stage3_core.sql =="
psql_cmd -f "$ROOT/supabase/migrations/20261125000000_stage3_core.sql"

echo "== Apply 20261125120000_stage3_review.sql =="
psql_cmd -f "$ROOT/supabase/migrations/20261125120000_stage3_review.sql"

echo "== Apply 20261126210000_compare_foundation.sql =="
psql_cmd -f "$ROOT/supabase/migrations/20261126210000_compare_foundation.sql"
echo "== Apply 20261127210000_compare_live.sql =="
psql_cmd -f "$ROOT/supabase/migrations/20261127210000_compare_live.sql"

echo "== Apply 20261127210001_compare_survey_after_decision.sql =="
psql_cmd -f "$ROOT/supabase/migrations/20261127210001_compare_survey_after_decision.sql"

echo "== Apply 20261127210002_compare_audience_metrics.sql =="
psql_cmd -f "$ROOT/supabase/migrations/20261127210002_compare_audience_metrics.sql"

echo "== Apply 20261127210003_compare_internal_refills.sql =="
psql_cmd -f "$ROOT/supabase/migrations/20261127210003_compare_internal_refills.sql"

echo "== Apply 20261201000000_budget_limit_5000.sql =="
psql_cmd -f "$ROOT/supabase/migrations/20261201000000_budget_limit_5000.sql"

echo "== Select each view (limit 1) =="
psql_cmd -f "$ROOT/supabase/tests/verify_views.sql"

echo "== rls_revoke.sql as authenticated =="
psql_cmd -c "set role authenticated;" -f "$ROOT/supabase/tests/rls_revoke.sql"

echo "== Compare foundation constraints and RLS =="
psql_cmd -f "$ROOT/supabase/tests/compare_foundation.sql"
echo "== Compare turn, survey and budget transactions =="
psql_cmd -f "$ROOT/supabase/tests/compare_live.sql"

echo "== Postgres migration verify OK =="
