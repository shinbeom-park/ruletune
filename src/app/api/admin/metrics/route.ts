import { NextResponse } from "next/server";
import { z } from "zod";

import { authorizeAdmin, loadAdminMetrics } from "@/server/admin";
import { loadCompareDashboard } from "@/server/compare/dashboard";

const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD");

export async function GET(request: Request) {
  const url = new URL(request.url);
  const sessionId = url.searchParams.get("session_id") ?? crypto.randomUUID();
  const access = await authorizeAdmin(sessionId);
  if (!access.ok) {
    return NextResponse.json({ error: access.reason }, { status: 403 });
  }
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
  }).format(new Date());
  const fromRaw = url.searchParams.get("from") ?? today;
  const toRaw = url.searchParams.get("to") ?? today;
  if (
    !daySchema.safeParse(fromRaw).success ||
    !daySchema.safeParse(toRaw).success
  ) {
    return NextResponse.json({ error: "invalid_range" }, { status: 400 });
  }
  if (fromRaw > toRaw) {
    return NextResponse.json({ error: "invalid_range" }, { status: 400 });
  }
  const [metrics, compare] = await Promise.all([
    loadAdminMetrics(fromRaw, toRaw),
    loadCompareDashboard(fromRaw, toRaw).catch(() => null),
  ]);
  return NextResponse.json({ from: fromRaw, to: toRaw, ...metrics, compare });
}
