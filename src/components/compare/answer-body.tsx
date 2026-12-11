"use client";

import { Check, Copy } from "lucide-react";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import {
  listGroups,
  listTree,
  parseBlocks,
  parseInline,
  toHtml,
  toPlainText,
  type Inline,
  type ListNode,
} from "@/lib/compare/markdown";

function InlineText({ nodes }: { nodes: Inline[] }) {
  return (
    <>
      {nodes.map((node, index) => {
        if (node.type === "text")
          return (
            <Fragment key={index}>
              {node.text.split("\n").map((part, line) => (
                <Fragment key={line}>
                  {line > 0 && <br />}
                  {part}
                </Fragment>
              ))}
            </Fragment>
          );
        if (node.type === "code") return <code key={index}>{node.text}</code>;
        if (node.type === "strong")
          return (
            <strong key={index}>
              <InlineText nodes={node.children} />
            </strong>
          );
        return (
          <em key={index}>
            <InlineText nodes={node.children} />
          </em>
        );
      })}
    </>
  );
}

function text(value: string) {
  return <InlineText nodes={parseInline(value)} />;
}

function List({ nodes }: { nodes: ListNode[] }): ReactNode {
  return listGroups(nodes).map((group, index) => {
    const items = group.nodes.map((node, item) => (
      <li key={item}>
        {text(node.item.text)}
        {node.children.length > 0 && <List nodes={node.children} />}
      </li>
    ));
    return group.ordered ? (
      <ol key={index} start={group.start}>
        {items}
      </ol>
    ) : (
      <ul key={index}>{items}</ul>
    );
  });
}

/** 답변 본문. 마크다운 기호를 실제 서식으로 그린다. */
export function AnswerBody({ source }: { source: string }) {
  return (
    <div className="dl-liveAnswer dl-markdown">
      {parseBlocks(source).map((block, index) => {
        switch (block.type) {
          case "paragraph":
            return <p key={index}>{text(block.text)}</p>;
          case "heading": {
            const Tag = `h${block.level + 2}` as "h3" | "h4" | "h5" | "h6";
            return <Tag key={index}>{text(block.text)}</Tag>;
          }
          case "quote":
            return <blockquote key={index}>{text(block.text)}</blockquote>;
          case "code":
            return (
              <pre key={index}>
                <code>{block.text}</code>
              </pre>
            );
          case "rule":
            return <hr key={index} />;
          case "list":
            return (
              <Fragment key={index}>
                <List nodes={listTree(block.items)} />
              </Fragment>
            );
          case "table":
            return (
              <div
                key={index}
                className="dl-answerTable"
                tabIndex={0}
                role="region"
                aria-label="답변 표"
              >
                <table>
                  <thead>
                    <tr>
                      {block.headings.map((heading, column) => (
                        <th key={column} scope="col">
                          {text(heading)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {block.rows.map((row, rowIndex) => (
                      <tr key={rowIndex}>
                        {block.headings.map((_, column) => (
                          <td key={column}>{text(row[column] ?? "")}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
        }
      })}
    </div>
  );
}

/**
 * 서식을 살려 복사한다. 문서 도구에는 굵게·목록이 그대로 붙고,
 * 메모장처럼 글만 받는 곳에는 별표 없는 글이 붙는다.
 */
async function copyFormatted(source: string) {
  const plain = toPlainText(source);
  if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          "text/plain": new Blob([plain], { type: "text/plain" }),
          "text/html": new Blob([toHtml(source)], { type: "text/html" }),
        }),
      ]);
      return;
    } catch {
      // 일부 브라우저는 HTML 복사를 막는다. 글만 복사한다.
    }
  }
  await navigator.clipboard.writeText(plain);
}

/** 코드 블록처럼 마우스를 올리거나 포커스하면 나타나는 복사 버튼 */
export function CopyAnswerButton({
  source,
  label,
}: {
  source: string;
  label: string;
}) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  return (
    <button
      type="button"
      className="dl-answerCopy"
      data-state={state}
      aria-label={state === "done" ? `${label} 복사 완료` : `${label} 복사`}
      onClick={() => {
        void copyFormatted(source)
          .then(() => setState("done"))
          .catch(() => setState("failed"))
          .finally(() => {
            window.clearTimeout(timer.current);
            timer.current = window.setTimeout(() => setState("idle"), 2_000);
          });
      }}
    >
      {state === "done" ? (
        <Check size={15} aria-hidden="true" />
      ) : (
        <Copy size={15} aria-hidden="true" />
      )}
      <span>
        {state === "done"
          ? "복사했어요"
          : state === "failed"
            ? "복사 실패"
            : "복사"}
      </span>
    </button>
  );
}
