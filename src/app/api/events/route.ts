import { NextResponse } from "next/server";

import {
  isClientEventName,
  isClientWaitClosedAction,
  validateAnalyticsEvent,
} from "@/lib/events/schema";
import { getSessionUser } from "@/server/auth";
import { recordAnalyticsEvent } from "@/server/events";
import { getStore } from "@/server/store";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const name =
    body && typeof body === "object" && "event_name" in body
      ? String((body as { event_name?: unknown }).event_name ?? "")
      : "";
  if (!isClientEventName(name)) {
    return NextResponse.json({ error: "unknown_event" }, { status: 400 });
  }
  if (name === "wait_closed") {
    const action = (body as { props?: { action?: unknown } }).props?.action;
    if (!isClientWaitClosedAction(action)) {
      return NextResponse.json({ error: "invalid_props" }, { status: 400 });
    }
  }
  const user = await getSessionUser();
  const jobId =
    body && typeof body === "object" && "job_id" in body
      ? ((body as { job_id?: string | null }).job_id ?? null)
      : null;
  if (jobId) {
    if (!user) {
      return NextResponse.json({ error: "unauthenticated" }, { status: 401 });
    }
    const job = await getStore().getJob(jobId);
    if (!job || job.userId !== user.authUserId) {
      return NextResponse.json({ error: "not_found" }, { status: 400 });
    }
  }
  const parsed = validateAnalyticsEvent({
    ...body,
    event_name: name,
    occurred_at: undefined,
    user_id: user?.analyticsUserId ?? null,
  });
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }
  const result = await recordAnalyticsEvent({
    ...parsed.event,
    occurred_at: undefined,
    user_id: user?.analyticsUserId ?? null,
  });
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error },
      { status: result.status },
    );
  }
  return NextResponse.json({ ok: true });
}
