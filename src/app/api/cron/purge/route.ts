import { NextResponse } from "next/server";

import { LIMITS } from "@/lib/limits";
import { ENV_KEYS } from "@/lib/env";
import { timingSafeEqualString } from "@/lib/timing-safe";
import { emitEvent } from "@/server/events";
import { getStore } from "@/server/store";

const CRON_SESSION = "00000000-0000-4000-8000-000000000099";

function isAuthorized(request: Request) {
  const secret = process.env[ENV_KEYS.cronSecret];
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  return timingSafeEqualString(header, `Bearer ${secret}`);
}

export async function GET(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const store = getStore();
  const expired = await store.expireWaitingJobs();
  for (const jobId of expired.expiredIds) {
    await emitEvent({
      event_name: "wait_closed",
      user_id: null,
      session_id: CRON_SESSION,
      job_id: jobId,
      props: {
        action: "expired",
        unused_reservation_released: true,
        credit_kept: true,
      },
    });
  }
  const captured = await store.captureStaleReservations(10 * 60 * 1000);
  const result = await store.purgeExpired(LIMITS.deletionPurgeDays);
  return NextResponse.json({
    ok: true,
    expired: expired.expiredIds.length,
    captured,
    ...result,
  });
}
