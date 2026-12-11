/**
 * 비교 답변에 쓰는 작은 마크다운 해석기.
 * 실제 ChatGPT·Claude 화면처럼 굵게, 목록, 제목, 표, 코드를 그려서
 * 별표(**) 같은 기호가 그대로 보이지 않게 한다. HTML은 만들지 않고 구조만 돌려준다.
 */

export type Inline =
  | { type: "text"; text: string }
  | { type: "strong"; children: Inline[] }
  | { type: "em"; children: Inline[] }
  | { type: "code"; text: string };

export type ListItem = {
  depth: number;
  text: string;
  ordered: boolean;
  number: number;
};

type Block =
  | { type: "paragraph"; text: string }
  | { type: "heading"; level: 1 | 2 | 3 | 4; text: string }
  | { type: "list"; ordered: boolean; start: number; items: ListItem[] }
  | { type: "quote"; text: string }
  | { type: "code"; text: string }
  | { type: "rule" }
  | { type: "table"; headings: string[]; rows: string[][] };

const fenceLine = /^ {0,3}(`{3,}|~{3,})(.*)$/;
// 닫는 # 묶음은 앞에 공백이 있을 때만 뗀다. 「## C#」의 #은 글자다.
const headingLine = /^ {0,3}(#{1,6})\s+(\S.*?)(?:\s+#+)?\s*$/;
const bulletLine = /^(\s*)(?:[-*+•·ㆍ])\s+(.*)$/;
const orderedLine = /^(\s*)(\d{1,3})[.)]\s+(.*)$/;
const quoteLine = /^ {0,3}>\s?(.*)$/;
const ruleLine = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const hasPipe = /(?<!\\)\|/;
const dividerCell = /^:?-{3,}:?$/;

function cells(line: string) {
  const row = line
    .trim()
    .replace(/^\|/, "")
    .replace(/(?<!\\)\|$/, "");
  return row
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim().replace(/\\\|/g, "|"));
}

function depthOf(indent: string) {
  const width = indent.replace(/\t/g, "  ").length;
  return Math.min(3, Math.floor(width / 2));
}

function listMatch(line: string): ListItem | null {
  const ordered = line.match(orderedLine);
  if (ordered)
    return {
      depth: depthOf(ordered[1]),
      text: ordered[3],
      ordered: true,
      number: Number(ordered[2]),
    };
  const bullet = line.match(bulletLine);
  if (bullet && !ruleLine.test(line))
    return {
      depth: depthOf(bullet[1]),
      text: bullet[2],
      ordered: false,
      number: 0,
    };
  return null;
}

function startsBlock(line: string) {
  return (
    fenceLine.test(line) ||
    headingLine.test(line) ||
    quoteLine.test(line) ||
    ruleLine.test(line)
  );
}

export function parseBlocks(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let paragraph: string[] = [];

  const flush = () => {
    const text = paragraph.join("\n").trim();
    if (text) blocks.push({ type: "paragraph", text });
    paragraph = [];
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];

    const fence = line.match(fenceLine);
    if (fence) {
      flush();
      const body: string[] = [];
      index += 1;
      while (index < lines.length) {
        const closing = lines[index].match(fenceLine);
        if (closing && closing[1].startsWith(fence[1][0]) && !closing[2].trim())
          break;
        body.push(lines[index]);
        index += 1;
      }
      blocks.push({ type: "code", text: body.join("\n") });
      continue;
    }

    if (!line.trim()) {
      flush();
      continue;
    }

    const next = lines[index + 1];
    if (next !== undefined && hasPipe.test(line) && hasPipe.test(next)) {
      const headings = cells(line);
      const dividers = cells(next);
      if (
        headings.length === dividers.length &&
        dividers.every((cell) => dividerCell.test(cell))
      ) {
        flush();
        const rows: string[][] = [];
        index += 1;
        while (index + 1 < lines.length && hasPipe.test(lines[index + 1])) {
          rows.push(cells(lines[++index]));
        }
        blocks.push({ type: "table", headings, rows });
        continue;
      }
    }

    if (ruleLine.test(line)) {
      flush();
      blocks.push({ type: "rule" });
      continue;
    }

    const heading = line.match(headingLine);
    if (heading) {
      flush();
      blocks.push({
        type: "heading",
        level: Math.min(4, heading[1].length) as 1 | 2 | 3 | 4,
        text: heading[2],
      });
      continue;
    }

    const quote = line.match(quoteLine);
    if (quote) {
      flush();
      const body = [quote[1]];
      while (index + 1 < lines.length && quoteLine.test(lines[index + 1])) {
        body.push(lines[++index].match(quoteLine)?.[1] ?? "");
      }
      blocks.push({ type: "quote", text: body.join("\n").trim() });
      continue;
    }

    const first = listMatch(line);
    if (first) {
      flush();
      const items: ListItem[] = [];
      let cursor = index;
      while (cursor < lines.length) {
        const current = lines[cursor];
        const item = listMatch(current);
        if (item) {
          items.push(item);
          cursor += 1;
          continue;
        }
        // 빈 줄 없이 이어지는 줄은 앞 항목의 연속이다.
        if (current.trim() && !startsBlock(current)) {
          items[items.length - 1].text += `\n${current.trim()}`;
          cursor += 1;
          continue;
        }
        break;
      }
      blocks.push({
        type: "list",
        ordered: first.ordered,
        start: first.number,
        items,
      });
      index = cursor - 1;
      continue;
    }

    paragraph.push(line);
  }
  flush();
  return blocks;
}

/** 굵게(** 또는 __), 기울임(*), 인라인 코드(`)만 해석한다. 짝이 없는 기호는 글자로 둔다. */
export function parseInline(text: string): Inline[] {
  const result: Inline[] = [];
  let buffer = "";
  const push = () => {
    if (buffer) result.push({ type: "text", text: buffer });
    buffer = "";
  };

  let index = 0;
  while (index < text.length) {
    const rest = text.slice(index);

    if (rest.startsWith("`")) {
      const end = text.indexOf("`", index + 1);
      if (end > index + 1) {
        push();
        result.push({ type: "code", text: text.slice(index + 1, end) });
        index = end + 1;
        continue;
      }
    }

    const strong = rest.match(/^(\*\*|__)(?=\S)([\s\S]+?)(?<=\S)\1/);
    if (strong) {
      push();
      result.push({ type: "strong", children: parseInline(strong[2]) });
      index += strong[0].length;
      continue;
    }

    const em = rest.match(/^\*(?=[^\s*])([^*\n]+?)(?<=\S)\*(?!\*)/);
    if (em && !/\w/.test(text[index - 1] ?? "")) {
      push();
      result.push({ type: "em", children: parseInline(em[1]) });
      index += em[0].length;
      continue;
    }

    buffer += text[index];
    index += 1;
  }
  push();
  return result;
}

function inlinePlain(nodes: Inline[]): string {
  return nodes
    .map((node) =>
      node.type === "text" || node.type === "code"
        ? node.text
        : inlinePlain(node.children),
    )
    .join("");
}

/** 기호를 떼어 낸 읽기용 글. 메모장·메신저에 붙여 넣을 때 쓴다. */
export function toPlainText(source: string): string {
  return parseBlocks(source)
    .map((block) => {
      switch (block.type) {
        case "paragraph":
        case "heading":
        case "quote":
          return inlinePlain(parseInline(block.text));
        case "code":
          return block.text;
        case "rule":
          return "";
        case "list": {
          return block.items
            .map((item) => {
              const pad = "  ".repeat(item.depth);
              const marker = item.ordered ? `${item.number}.` : "•";
              return `${pad}${marker} ${inlinePlain(parseInline(item.text))}`;
            })
            .join("\n");
        }
        case "table":
          return [block.headings, ...block.rows]
            .map((row) =>
              row.map((cell) => inlinePlain(parseInline(cell))).join("\t"),
            )
            .join("\n");
      }
    })
    .filter((part) => part !== "")
    .join("\n\n");
}

export type ListNode = { item: ListItem; children: ListNode[] };

/** 들여쓰기 깊이로 목록 항목을 나무 구조로 묶는다. */
export function listTree(items: ListItem[]): ListNode[] {
  const root: ListNode[] = [];
  const stack: ListNode[] = [];
  for (const item of items) {
    const node = { item, children: [] };
    while (stack.length && stack[stack.length - 1].item.depth >= item.depth)
      stack.pop();
    (stack.length ? stack[stack.length - 1].children : root).push(node);
    stack.push(node);
  }
  return root;
}

/** 같은 종류(번호/글머리)끼리 연속된 항목을 한 목록으로 묶는다. */
export function listGroups(nodes: ListNode[]) {
  const groups: { ordered: boolean; start: number; nodes: ListNode[] }[] = [];
  for (const node of nodes) {
    const last = groups[groups.length - 1];
    if (last && last.ordered === node.item.ordered) last.nodes.push(node);
    else
      groups.push({
        ordered: node.item.ordered,
        start: node.item.number || 1,
        nodes: [node],
      });
  }
  return groups;
}

function listHtml(nodes: ListNode[]): string {
  return listGroups(nodes)
    .map((group) => {
      const tag = group.ordered ? "ol" : "ul";
      const start =
        group.ordered && group.start !== 1 ? ` start="${group.start}"` : "";
      return `<${tag}${start}>${group.nodes
        .map(
          (node) =>
            `<li>${inlineHtml(parseInline(node.item.text))}${node.children.length ? listHtml(node.children) : ""}</li>`,
        )
        .join("")}</${tag}>`;
    })
    .join("");
}

function escapeHtml(text: string) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function inlineHtml(nodes: Inline[]): string {
  return nodes
    .map((node) => {
      if (node.type === "text")
        return escapeHtml(node.text).replace(/\n/g, "<br>");
      if (node.type === "code") return `<code>${escapeHtml(node.text)}</code>`;
      const tag = node.type === "strong" ? "strong" : "em";
      return `<${tag}>${inlineHtml(node.children)}</${tag}>`;
    })
    .join("");
}

/** 문서 도구(노션, 구글 문서)에 붙여 넣을 때 서식을 살리는 HTML. 모든 글자는 이스케이프한다. */
export function toHtml(source: string): string {
  return parseBlocks(source)
    .map((block) => {
      switch (block.type) {
        case "paragraph":
          return `<p>${inlineHtml(parseInline(block.text))}</p>`;
        case "heading":
          return `<h${block.level + 1}>${inlineHtml(parseInline(block.text))}</h${block.level + 1}>`;
        case "quote":
          return `<blockquote>${inlineHtml(parseInline(block.text))}</blockquote>`;
        case "code":
          return `<pre><code>${escapeHtml(block.text)}</code></pre>`;
        case "rule":
          return "<hr>";
        case "list":
          return listHtml(listTree(block.items));
        case "table":
          return `<table><thead><tr>${block.headings
            .map((cell) => `<th>${inlineHtml(parseInline(cell))}</th>`)
            .join("")}</tr></thead><tbody>${block.rows
            .map(
              (row) =>
                `<tr>${block.headings
                  .map(
                    (_, column) =>
                      `<td>${inlineHtml(parseInline(row[column] ?? ""))}</td>`,
                  )
                  .join("")}</tr>`,
            )
            .join("")}</tbody></table>`;
      }
    })
    .join("");
}
