import { NextResponse } from "next/server";

import { allowedRequestOrigin, safeNextPath } from "@/lib/auth-redirect";
import { getSupabasePublicConfig } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = safeNextPath(url.searchParams.get("next"));
  const origin = allowedRequestOrigin(request);
  if (!getSupabasePublicConfig()) {
    return NextResponse.redirect(new URL("/compare", origin));
  }
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      return NextResponse.redirect(new URL("/compare?login=failed", origin));
    }
  }
  return NextResponse.redirect(new URL(next, origin));
}
