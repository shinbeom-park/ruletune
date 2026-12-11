import "server-only";

import { getSupabasePublicConfig } from "@/lib/env";
import { isProductionRuntime } from "@/lib/runtime";
import { createMemoryStore } from "@/server/store-memory";
import { createSupabaseStore } from "@/server/store-supabase";
import type { Store } from "@/server/types";

let cached: Store | null = null;

function canUseSupabase() {
  return Boolean(
    getSupabasePublicConfig() && process.env.SUPABASE_SERVICE_ROLE_KEY,
  );
}

export function getStore(): Store {
  if (cached) return cached;
  if (canUseSupabase()) {
    cached = createSupabaseStore();
    return cached;
  }
  if (isProductionRuntime()) {
    throw new Error("memory store is not allowed in production");
  }
  cached = createMemoryStore();
  return cached;
}

export function isUsingMemoryStore() {
  return !canUseSupabase();
}
