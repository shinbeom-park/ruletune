import "server-only";

import { createClient } from "@supabase/supabase-js";
import { ENV_KEYS, requireSupabasePublicConfig } from "@/lib/env";

/** 서비스 롤 키는 서버에서만 사용한다. 브라우저·NEXT_PUBLIC_에 넣지 말 것. */
export function createServiceRoleClient() {
  const { url } = requireSupabasePublicConfig();
  const serviceRoleKey = process.env[ENV_KEYS.supabaseServiceRoleKey];

  if (!serviceRoleKey) {
    throw new Error(
      `${ENV_KEYS.supabaseServiceRoleKey}가 없습니다. 서버 환경에서만 설정하세요.`,
    );
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
