import { describe, expect, it } from "vitest";

import {
  CLIENT_EVENT_NAMES,
  isClientEventName,
  isClientWaitClosedAction,
} from "@/lib/events/schema";

describe("클라이언트 이벤트 허용 목록", () => {
  it("서버 전용 이름은 클라이언트 목록에 없다", () => {
    expect(CLIENT_EVENT_NAMES).toEqual([
      "submit_clicked",
      "confirm_sent",
      "answers_submitted",
      "result_copied",
      "feedback_applied",
      "feedback_outcome",
      "wait_closed",
      "compare_decision",
    ]);
    expect(isClientEventName("job_completed")).toBe(false);
    expect(isClientEventName("server_pii_blocked")).toBe(false);
    expect(isClientEventName("wait_closed")).toBe(true);
  });

  it("wait_closed expired는 클라이언트에서 받지 않는다", () => {
    expect(isClientWaitClosedAction("cancelled")).toBe(true);
    expect(isClientWaitClosedAction("resumed")).toBe(true);
    expect(isClientWaitClosedAction("expired")).toBe(false);
  });
});
