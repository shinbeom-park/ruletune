import { describe, expect, it } from "vitest";

import { restorePlaceholders } from "@/lib/masking";

const mapping = new Map([
  ["[주민번호_1]", "900101-1234568"],
  ["[휴대전화번호_1]", "010-2345-6789"],
]);

describe("복원 가·나·다", () => {
  it("발급하지 않은 자리표시가 있으면 전체를 복원하지 않는다", () => {
    const result = restorePlaceholders(
      "안녕 [주민번호_1] [여권번호_9]",
      mapping,
    );
    expect(result.state).toBe("masked");
    expect(result.reason).toBe("unissued");
    expect(result.text).toContain("[주민번호_1]");
  });

  it("모양이 바뀐 자리표시가 있으면 전체를 복원하지 않는다", () => {
    const result = restorePlaceholders("값 [주민번호_1x]", mapping);
    expect(result.state).toBe("masked");
    expect(result.reason).toBe("altered");
  });

  it("일부 자리표시만 없어도 나머지는 복원한다", () => {
    const result = restorePlaceholders("번호 [휴대전화번호_1] 끝", mapping);
    expect(result.state).toBe("partial");
    expect(result.text).toBe("번호 010-2345-6789 끝");
  });

  it("같은 자리표시가 여러 번이면 모두 복원한다", () => {
    const result = restorePlaceholders(
      "[주민번호_1] 그리고 [주민번호_1]",
      mapping,
    );
    expect(result.state).toBe("partial");
    expect(result.text).toBe("900101-1234568 그리고 900101-1234568");
  });

  it("원문에 있던 예약 자리표시는 충돌이 아니다", () => {
    const result = restorePlaceholders(
      "[가린정보_1] [주민번호_1]",
      mapping,
      new Set(["[가린정보_1]"]),
    );
    expect(result.state).toBe("partial");
    expect(result.text).toBe("[가린정보_1] 900101-1234568");
  });
});
