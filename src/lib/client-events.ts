export async function trackEvent(
  event_name: string,
  session_id: string,
  props: Record<string, unknown>,
  job_id: string | null = null,
) {
  try {
    await fetch("/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event_name, session_id, job_id, props }),
    });
  } catch {
    // 분석 실패는 사용자 흐름을 막지 않는다.
  }
}
