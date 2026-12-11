import { describe, expect, it } from "vitest";
import {
  listTree,
  parseBlocks,
  parseInline,
  toHtml,
  toPlainText,
} from "@/lib/compare/markdown";

const answer = `왕복 3시간이라면 **세후로 더 받는 돈, 매주 더 쓰는 시간**을 함께 놓고 판단해 봐.

1. **통근에 쓰는 시간에 값을 매겨 봐.** 세후 연봉 인상분에서
추가 교통비를 빼.
2. **평일 일정을 그려 봐.**
   - 수면
   - 운동

| 항목 | 기존 |
| --- | --- |
| **시간** | 10시간 |`;

describe("비교 답변 마크다운", () => {
  it("별표 두 개를 굵게로 해석하고 기호를 남기지 않는다", () => {
    expect(parseInline("앞 **굵게** 뒤")).toEqual([
      { type: "text", text: "앞 " },
      { type: "strong", children: [{ type: "text", text: "굵게" }] },
      { type: "text", text: " 뒤" },
    ]);
    expect(toPlainText(answer)).not.toContain("**");
  });

  it("짝이 없는 별표는 글자로 둔다", () => {
    expect(parseInline("5 * 3 = 15")).toEqual([
      { type: "text", text: "5 * 3 = 15" },
    ]);
    expect(parseInline("**닫히지 않음")).toEqual([
      { type: "text", text: "**닫히지 않음" },
    ]);
  });

  it("번호 목록, 이어지는 줄, 들여쓴 하위 목록, 표를 나눈다", () => {
    const blocks = parseBlocks(answer);
    expect(blocks.map((block) => block.type)).toEqual([
      "paragraph",
      "list",
      "table",
    ]);
    const list = blocks[1];
    if (list.type !== "list") throw new Error("list");
    expect(list.items[0].text).toContain("추가 교통비를 빼.");
    const tree = listTree(list.items);
    expect(tree).toHaveLength(2);
    expect(tree[1].children.map((node) => node.item.text)).toEqual([
      "수면",
      "운동",
    ]);
  });

  it("복사용 HTML은 입력 글자를 이스케이프한다", () => {
    const html = toHtml("<script>alert(1)</script> **굵게**");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("<strong>굵게</strong>");
  });

  it("글만 복사할 때 번호와 글머리 기호를 읽기 좋게 남긴다", () => {
    const plain = toPlainText("- 하나\n- 둘\n\n3. 셋");
    expect(plain).toBe("• 하나\n• 둘\n\n3. 셋");
  });

  it("제목 끝의 #은 공백 뒤에 올 때만 닫는 기호로 뗀다", () => {
    expect(parseBlocks("## C#")).toEqual([
      { type: "heading", level: 2, text: "C#" },
    ]);
    expect(parseBlocks("### F# 팁 ###")).toEqual([
      { type: "heading", level: 3, text: "F# 팁" },
    ]);
  });

  it("구분선과 코드 블록을 알아본다", () => {
    const blocks = parseBlocks("앞\n\n---\n\n```\n**그대로**\n```");
    expect(blocks.map((block) => block.type)).toEqual([
      "paragraph",
      "rule",
      "code",
    ]);
    expect(toPlainText("```\n**그대로**\n```")).toBe("**그대로**");
  });
});
