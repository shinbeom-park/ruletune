import "server-only";

import {
  type ParsedAnalyticsEvent,
  validateAnalyticsEvent,
} from "@/lib/events/schema";
import { getStore } from "@/server/store";

export async function recordAnalyticsEvent(
  input: unknown,
): Promise<{ ok: true } | { ok: false; status: 400; error: string }> {
  const parsed = validateAnalyticsEvent(input);
  if (!parsed.ok) {
    return { ok: false, status: 400, error: parsed.error };
  }
  await persistEvent(parsed.event);
  return { ok: true };
}

export async function emitEvent(
  event: Omit<ParsedAnalyticsEvent, "occurred_at">,
) {
  const parsed = validateAnalyticsEvent({
    event_name: event.event_name,
    user_id: event.user_id,
    session_id: event.session_id,
    job_id: event.job_id,
    props: event.props,
  });
  if (!parsed.ok) {
    return;
  }
  try {
    await persistEvent(parsed.event);
  } catch {
    // 분석 실패가 완료·차감을 롤백하면 안 된다.
  }
}

async function persistEvent(event: ParsedAnalyticsEvent) {
  await getStore().insertEvent({
    event_name: event.event_name,
    user_id: event.user_id,
    session_id: event.session_id,
    job_id: event.job_id,
    props: event.props,
    occurredAt: undefined,
  });
}
