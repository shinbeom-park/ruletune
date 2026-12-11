import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChoiceList } from "@/components/compare/chat";

const choices = [
  { text: "첫째", choose: () => {} },
  { text: "둘째", choose: () => {} },
];

function render(props: Partial<Parameters<typeof ChoiceList>[0]> = {}) {
  return renderToStaticMarkup(
    createElement(ChoiceList, { label: "무엇을 고를까요?", choices, ...props }),
  );
}

describe("선택 목록", () => {
  it("기본 목록은 선택 상태를 표시하지 않는다", () => {
    const html = render();
    expect(html).not.toContain("dl-actMark");
    expect(html).not.toContain("data-act");
    expect(html).not.toContain("data-chosen");
    expect(html).not.toContain("aria-pressed");
    expect(html).toContain("<p>무엇을 고를까요?</p>");
  });

  it("강조하면 틀 표시와 「선택」 글자 표식을 붙인다", () => {
    const html = render({ emphasis: true });
    expect(html).toContain('data-act=""');
    expect(html).toContain('<span class="dl-actMark">선택</span>');
    expect(html).not.toContain("aria-pressed");
  });

  it("설명과 선택지의 「볼 점」을 주면 질문 아래와 선택지 안에 따로 그린다", () => {
    const html = render({
      hint: "고르면 답변을 나란히 보여 드려요.",
      choices: [
        { text: "첫째", note: "결론이 먼저 오는지 보세요", choose: () => {} },
        { text: "둘째", choose: () => {} },
      ],
    });
    expect(html).toContain(
      '<span class="dl-choiceHint">고르면 답변을 나란히 보여 드려요.</span>',
    );
    expect(html.match(/dl-choiceNote/g)).toHaveLength(1);
    expect(html).toContain("결론이 먼저 오는지 보세요");
  });

  it("고른 뒤에는 강조를 내리고 고른 줄을 알린다", () => {
    const html = render({ emphasis: true, chosen: "둘째" });
    expect(html).not.toContain("data-act");
    expect(html).toContain('data-chosen=""');
    expect(html).toContain('<span class="dl-actMark">선택함</span>');
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html.match(/aria-pressed="false"/g)).toHaveLength(1);
  });
});
