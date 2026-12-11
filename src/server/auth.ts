import "server-only";

import { cookies } from "next/headers";
import { getSupabasePublicConfig, isMockAuthEnabled } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";
import { getStore } from "@/server/store";
import type { SessionUser } from "@/server/types";

const DEV_SESSION_COOKIE = "pl_dev_session";
const DEV_USER_ID = "00000000-0000-4000-8000-000000000001";
const DEV_USER_EMAIL = "dev@localhost";

function mockUserFromCookie(value: string) {
  const authUserId =
    value === "1" ? DEV_USER_ID : value.length >= 8 ? value : "";
  if (!authUserId) return null;
  return {
    authUserId,
    email:
      authUserId === DEV_USER_ID
        ? DEV_USER_EMAIL
        : `dev+${authUserId.slice(0, 8)}@localhost`,
  };
}

export async function getSessionUser(): Promise<SessionUser | null> {
  if (isMockAuthEnabled()) {
    const store = await cookies();
    const token = store.get(DEV_SESSION_COOKIE)?.value;
    if (!token) return null;
    const identity = mockUserFromCookie(token);
    if (!identity) return null;
    return getStore().getOrCreateProfile(identity);
  }

  const config = getSupabasePublicConfig();
  if (!config) return null;
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  return getStore().getOrCreateProfile({
    authUserId: data.user.id,
    email: data.user.email ?? null,
  });
}
