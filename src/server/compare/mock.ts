import "server-only";

import type { CompareResponse } from "@/lib/compare/contract";

export function getMockCompareResponse(requestId: string): CompareResponse {
  return {
    requestId,
    answers: {
      existing: "먼저 목표를 정하고 필요한 자료를 모아 보세요.",
      improved:
        "목표를 한 문장으로 적으세요. 필요한 자료를 세 가지로 추린 뒤, 오늘 할 수 있는 첫 행동을 정하세요.",
    },
  };
}
