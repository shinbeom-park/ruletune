import { isProductionRuntime } from "@/lib/runtime";

export const ENV_KEYS = {
  supabaseUrl: "NEXT_PUBLIC_SUPABASE_URL",
  supabaseAnonKey: "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  supabasePublishableKey: "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  supabaseServiceRoleKey: "SUPABASE_SERVICE_ROLE_KEY",
  openaiApiKey: "OPENAI_API_KEY",
  openaiModel: "OPENAI_MODEL",
  adminEmails: "ADMIN_EMAILS",
  cronSecret: "CRON_SECRET",
  budgetKrw: "BUDGET_KRW",
  allowMock: "ALLOW_MOCK",
  compareEnabled: "RULETUNE_COMPARE_ENABLED",
  comparePrivacyUrl: "RULETUNE_PRIVACY_URL",
  comparePrivacyOperator: "RULETUNE_PRIVACY_OPERATOR",
  comparePrivacyContact: "RULETUNE_PRIVACY_CONTACT_EMAIL",
  comparePrivacyEffectiveDate: "RULETUNE_PRIVACY_EFFECTIVE_DATE",
  openaiInputUsdPerMtok: "OPENAI_INPUT_USD_PER_MTOK",
  openaiOutputUsdPerMtok: "OPENAI_OUTPUT_USD_PER_MTOK",
  usdKrw: "USD_KRW",
} as const;

type SupabasePublicConfig = {
  url: string;
  publishableKey: string;
};

function getSupabaseAnonKey() {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    ""
  );
}

export function getSupabasePublicConfig(): SupabasePublicConfig | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = getSupabaseAnonKey();

  if (!url || !publishableKey) {
    return null;
  }

  return { url, publishableKey };
}

export function requireSupabasePublicConfig(): SupabasePublicConfig {
  const config = getSupabasePublicConfig();

  if (!config) {
    throw new Error(
      `${ENV_KEYS.supabaseUrl} 또는 ${ENV_KEYS.supabaseAnonKey}가 없습니다.`,
    );
  }

  return config;
}

export function getOpenAiModel() {
  return process.env[ENV_KEYS.openaiModel] || "gpt-6.2-sol";
}

export function getAdminEmails(): string[] {
  return (process.env[ENV_KEYS.adminEmails] ?? "")
    .split(",")
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);
}

export function getBudgetLimitKrw(fallback: number) {
  const raw = process.env[ENV_KEYS.budgetKrw];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function isMockAuthEnabled() {
  return !isProductionRuntime() && getSupabasePublicConfig() === null;
}

function positiveNumber(raw: string | undefined, fallback: number) {
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * GPT-6.2 Sol Standard 단가(1M 토큰당 USD). OpenAI 공개 가격 기준.
 * 캐시된 입력($0.10)은 따로 계산하지 않고 일반 입력 단가로 잡아 예산을 보수적으로 쓴다.
 */
export function getOpenAiUsdPerMtok() {
  return {
    input: positiveNumber(process.env[ENV_KEYS.openaiInputUsdPerMtok], 2),
    output: positiveNumber(process.env[ENV_KEYS.openaiOutputUsdPerMtok], 10),
  };
}

export function getUsdKrw() {
  return positiveNumber(process.env[ENV_KEYS.usdKrw], 1400);
}
