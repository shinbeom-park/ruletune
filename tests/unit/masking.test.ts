import { describe, expect, it } from "vitest";

import { makeValidRrn } from "@/lib/masking/checksum";
import {
  canMaskSelection,
  createMaskDraft,
  detectRequiredUnmasked,
  getMaskPreview,
  maskSelection,
  maskText,
  unmaskItem,
} from "@/lib/masking";
import { isPassportNumber } from "@/lib/masking/detect";

const rrn = makeValidRrn("900101", "1", "23456");
const alien = makeValidRrn("900101", "5", "23456");

describe("필수 7종 가림", () => {
  it("유효한 주민등록번호만 가리고 같은 값은 같은 번호를 쓴다", () => {
    const result = maskText(`앞 ${rrn} 뒤 ${rrn}`);
    expect(result.masked).toBe("앞 [주민번호_1] 뒤 [주민번호_1]");
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      type: "주민번호",
      required: true,
      kind: "required",
    });
  });

  it("체크섬·날짜가 틀린 주민번호 모양은 가리지 않는다", () => {
    expect(maskText("000000-0000000 일반 문장").masked).toBe(
      "000000-0000000 일반 문장",
    );
    expect(maskText("991332-1234567").items).toEqual([]);
  });

  it("외국인등록번호·여권·면허·비밀번호·인증키·상세주소를 가린다", () => {
    const text = [
      `등록 ${alien}`,
      "여권 M12345678",
      "면허 11-14-123456-01",
      "비밀번호: hunter2-secret",
      "키 sk\x2dabcdefghijklmnopqrstuvwxyz123456",
      "주소 서울특별시 강남구 테헤란로 123",
      "호수 101동 202호",
    ].join("\n");
    const result = maskText(text);
    const types = result.items.map((item) => item.type);
    expect(types).toEqual([
      "외국인등록번호",
      "여권번호",
      "운전면허번호",
      "계정비밀번호",
      "인증키",
      "상세주소",
      "상세주소",
    ]);
    expect(result.items.every((item) => item.required)).toBe(true);
  });
});

describe("권고 2종과 오탐 가드", () => {
  it("휴대전화와 Luhn을 통과한 카드만 가린다", () => {
    const result = maskText(
      "전화 010-2345-6789 카드 4111-1111-1111-1111 가짜 1234-5678-9012-3456",
    );
    expect(result.masked).toContain("[휴대전화번호_1]");
    expect(result.masked).toContain("[카드번호_1]");
    expect(result.masked).toContain("1234-5678-9012-3456");
    expect(result.items.every((item) => item.kind === "recommended")).toBe(
      true,
    );
  });

  it("한국어 일반 문장과 서울만 있는 글은 가리지 않는다", () => {
    expect(maskText("보고서를 짧게 써 주세요. 서울에 살아요.").items).toEqual(
      [],
    );
  });

  it("원문에 있는 자리표시 번호는 건너뛴다", () => {
    const result = maskText(`${rrn} [주민번호_1]`);
    expect(result.masked).toBe("[주민번호_2] [주민번호_1]");
  });
});

describe("직접 가림과 풀기", () => {
  it("선택한 구간만 [가린정보_n]으로 바꾸고 권고만 풀 수 있다", () => {
    const draft = createMaskDraft(`회사명과 ${rrn} 그리고 010-2345-6789`);
    const start = 0;
    const end = 3;
    const masked = maskSelection(draft, { start, end });
    expect(getMaskPreview(masked).masked.startsWith("[가린정보_1]")).toBe(true);
    expect(canMaskSelection(masked, { start, end })).toBe(false);
    const afterPhone = unmaskItem(masked, "[휴대전화번호_1]");
    expect(getMaskPreview(afterPhone).masked).toContain("010-2345-6789");
    const afterRequired = unmaskItem(afterPhone, "[주민번호_1]");
    expect(getMaskPreview(afterRequired).masked).toContain("[주민번호_1]");
  });
});

describe("주민·여권 탐지 보강", () => {
  it("유효 날짜면 체크섬과 무관하게 가리고 공백·전각을 정규화한다", () => {
    expect(maskText("900101-1234567").masked).toBe("[주민번호_1]");
    expect(maskText("900101 1234567").masked).toBe("[주민번호_1]");
    expect(maskText("９００１０１-１２３４５６７").masked).toBe("[주민번호_1]");
  });

  it("차세대 여권 번호와 라벨 형식을 가린다", () => {
    expect(maskText("여권 M123A4567").items[0]?.type).toBe("여권번호");
    expect(maskText("여권번호: A111B2222").masked).toContain("[여권번호_1]");
    expect(maskText("코드 M123A4567 끝").masked).toContain("[여권번호_1]");
    expect(isPassportNumber("M123A4567")).toBe(true);
    expect(isPassportNumber("M12345678")).toBe(true);
  });
});

describe("서버 2차 검사", () => {
  it("자리표시는 통과하고 미가림 주민번호만 유형·건수를 센다", () => {
    expect(detectRequiredUnmasked(`보관 [주민번호_1] 끝`)).toEqual([]);
    const hits = detectRequiredUnmasked(`유출 ${rrn}`);
    expect(hits).toHaveLength(1);
    expect(hits[0]?.type).toBe("주민번호");
  });
});
