"use client";

import { Check, RotateCcw } from "lucide-react";
import { useState, type ReactNode } from "react";
import type {
  AuditAction,
  AuditItem,
  AuditKind,
  CompareTarget,
} from "@/lib/compare/contract";
import { Btn } from "@/components/compare/parts";
import type { Improvement } from "@/lib/compare/history";

const KIND_LABEL: Record<AuditKind, string> = {
  personal: "나에 대한 정보",
  preference: "답변 취향",
  vague: "모호한 표현",
  duplicate: "중복",
  conflict: "서로 부딪힘",
  aggressive: "과한 강조",
  obsolete: "예전 모델용 요령",
  relocate: "더 맞는 자리가 있어요",
};

type Group = "remove" | "refine" | "move" | "keep";
const GROUP_ORDER = ["remove", "refine", "move", "keep"] as const;
const GROUP_OF: Record<AuditAction, Group> = {
  remove: "remove",
  rewrite: "refine",
  merge: "refine",
  keep: "keep",
};
/** 지침에 남겼지만 다른 기능에 두면 더 잘 지켜지는 규칙은 따로 묶어 보여 준다. */
function groupOf(item: AuditItem): Group {
  return item.kind === "relocate" && item.action === "keep"
    ? "move"
    : GROUP_OF[item.action];
}
const GROUP_TITLE: Record<Group, string> = {
  remove: "덜어 낸 것",
  refine: "다듬은 것",
  move: "옮기면 더 잘 지켜지는 것",
  keep: "그대로 지킨 것",
};
const GROUP_HINT: Record<Group, string> = {
  remove:
    "요즘 모델은 이미 알아서 하거나, 오히려 역효과가 나는 문장이에요. 필요하면 되살릴 수 있어요.",
  refine: "뜻은 그대로 두고 모델이 더 정확히 따르도록 고쳤어요.",
  move: "지침에는 그대로 남겼어요. 다만 이런 규칙은 아래에 적은 기능에 두면 더 확실하게 지켜져요.",
  keep: "나만 줄 수 있는 정보와 취향이라 그대로 지켰어요.",
};

/** 진단이 생기기 전에 저장한 대화의 변경 목록을 같은 모양으로 보여 준다. */
function auditFrom(improvement: Improvement): {
  items: AuditItem[];
  legacy: boolean;
} {
  if (improvement.audit) return { items: improvement.audit, legacy: false };
  // 예전 기록의 「추가」는 원문에 없던 문장이라 진단 묶음에 넣지 않는다.
  return {
    legacy: true,
    items: (improvement.changes ?? []).flatMap((change) =>
      change.kind === "add" || !change.before
        ? []
        : [
            {
              quote: change.before,
              kind: "preference" as const,
              action:
                change.kind === "del"
                  ? ("remove" as const)
                  : ("rewrite" as const),
              after: change.kind === "mod" ? change.after : null,
              reason: change.reason,
            },
          ],
    ),
  };
}

const num = (value: number) => value.toLocaleString("ko-KR");

/** Codex가 프로젝트 지침으로 읽는 기본 한도(project_doc_max_bytes, 파일 전체 합계). 근거는 docs/upgrade-engine.md. */
const CODEX_MAX_BYTES = 32 * 1024;
/** ChatGPT 맞춤 지침 칸 한도로 알려진 값. 도움말 원문은 확인하지 못했다(docs/upgrade-engine.md). */
const CHATGPT_FREE_CHARS = 1_500;
const CHATGPT_PAID_CHARS = 5_000;

function lengthNote(
  target: CompareTarget,
  text: string,
  originalLength?: number,
) {
  const saved = originalLength === undefined ? 0 : originalLength - text.length;
  // 줄어든 글자 수는 화면에서 직접 센 값이다. 조금 줄어든 것은 말하지 않는다.
  const delta =
    originalLength !== undefined && saved >= 20
      ? ` · 기존 ${num(originalLength)}자에서 ${num(saved)}자 줄었어요`
      : "";
  if (target !== "chatgpt" && target !== "claude") {
    const lines = text.split("\n").length;
    const warn =
      target === "claude_code" || target === "claude_code_personal"
        ? lines > 200
          ? "Claude Code 문서는 200줄 이하를 권해요."
          : ""
        : target === "codex" &&
            new TextEncoder().encode(text).length > CODEX_MAX_BYTES
          ? "Codex는 기본 설정에서 프로젝트 지침을 모두 합쳐 32KiB까지만 읽어요."
          : "";
    return { text: `${num(lines)}줄 · ${num(text.length)}자${delta}`, warn };
  }
  const count = text.length;
  return {
    text: `${num(count)}자${delta}`,
    warn:
      target === "chatgpt" && count > CHATGPT_FREE_CHARS
        ? count > CHATGPT_PAID_CHARS
          ? "ChatGPT 지침 칸은 유료 요금제에서도 5,000자까지로 알려져 있어요. 붙여 넣을 때 잘리지 않는지 확인해 주세요."
          : "ChatGPT 무료 요금제의 지침 칸은 1,500자까지로 알려져 있어요. 유료 요금제는 5,000자까지예요. 붙여 넣을 때 잘리지 않는지 확인해 주세요."
        : "",
  };
}

export function UpgradeReport({
  id,
  title,
  improvement,
  originalLength,
  target,
  isCurrent,
  busy,
  onRebuild,
  instruction,
}: {
  id: string;
  title: string;
  improvement: Improvement & { copyText: string };
  /** 가린 원문의 글자 수. 개선 지침이 얼마나 줄었는지 보여 줄 때 쓴다. */
  originalLength?: number;
  target: CompareTarget;
  isCurrent: boolean;
  busy: boolean;
  onRebuild: (keep: string[]) => void;
  instruction: ReactNode;
}) {
  const [kept, setKept] = useState<string[]>([]);
  // 처음 만든 지침에서는 진단을 펼쳐 보여 주고, 이후에는 사용자가 연 상태를 따른다.
  const [auditOpen, setAuditOpen] = useState(isCurrent);
  const { items, legacy } = auditFrom(improvement);
  const groups = GROUP_ORDER.map((group) => ({
    group,
    items: items.filter((item) => groupOf(item) === group),
  })).filter(({ items: groupItems }) => groupItems.length > 0);
  const counts = Object.fromEntries(
    groups.map(({ group, items: groupItems }) => [group, groupItems.length]),
  ) as Partial<Record<Group, number>>;
  const canRestore = isCurrent && !legacy;
  const length = lengthNote(target, improvement.improvedMasked, originalLength);

  function toggle(quote: string) {
    setKept((current) =>
      current.includes(quote)
        ? current.filter((item) => item !== quote)
        : [...current, quote],
    );
  }

  return (
    <div className="dl-upgrade">
      <h2 id={id} tabIndex={-1}>
        {title}
      </h2>
      {improvement.summary && (
        <p className="dl-upgradeSummary">{improvement.summary}</p>
      )}
      {groups.length > 0 && (
        <p className="dl-upgradeCounts">
          {(["keep", "refine", "move", "remove"] as const)
            .filter((group) => counts[group])
            .map((group) => (
              <span key={group} data-group={group}>
                {GROUP_TITLE[group]} <b>{counts[group]}</b>
              </span>
            ))}
        </p>
      )}

      {instruction}
      <p className="dl-meta dl-upgradeLength">
        개선 지침 {length.text}
        {length.warn && <span className="dl-upgradeWarn"> {length.warn}</span>}
      </p>
      {groups.length > 0 && (
        <details
          className="dl-chatDisclosure dl-audit"
          open={auditOpen}
          onToggle={(event) => {
            // 안쪽 「그대로 지킨 것」을 여닫을 때 올라오는 이벤트는 무시한다.
            if (event.target === event.currentTarget)
              setAuditOpen(event.currentTarget.open);
          }}
        >
          <summary>한 줄씩 진단한 내용 보기</summary>
          {groups.map(({ group, items: groupItems }) => {
            const list = (
              <ul>
                {groupItems.map((item, index) => {
                  const restored = kept.includes(item.quote);
                  return (
                    <li
                      key={`${index}-${item.quote}`}
                      data-action={item.action}
                      data-restored={restored || undefined}
                    >
                      <span className="dl-auditKind" data-kind={item.kind}>
                        {KIND_LABEL[item.kind]}
                      </span>
                      {item.action === "keep" ? (
                        <p className="dl-auditQuote">{item.quote}</p>
                      ) : (
                        <>
                          <del className="dl-auditQuote">{item.quote}</del>
                          {item.after && (
                            <ins className="dl-auditAfter">
                              <span aria-hidden="true">→ </span>
                              {item.after}
                            </ins>
                          )}
                        </>
                      )}
                      <p className="dl-auditReason">{item.reason}</p>
                      {canRestore && item.action !== "keep" && (
                        <button
                          type="button"
                          className="dl-auditRestore"
                          aria-pressed={restored}
                          aria-label={`원문 그대로 두기: ${item.quote.length > 60 ? `${item.quote.slice(0, 59)}…` : item.quote}`}
                          onClick={() => toggle(item.quote)}
                        >
                          {restored ? (
                            <Check size={14} aria-hidden="true" />
                          ) : (
                            <RotateCcw size={14} aria-hidden="true" />
                          )}
                          원문 그대로 두기
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            );
            return (
              <section
                key={group}
                className="dl-auditGroup"
                data-group={group}
                aria-label={GROUP_TITLE[group]}
              >
                <h3>
                  {GROUP_TITLE[group]} <span>{groupItems.length}</span>
                </h3>
                <p className="dl-meta">{GROUP_HINT[group]}</p>
                {group === "keep" ? (
                  // 바뀌지 않은 문장은 접어 둔다. 바뀐 것부터 보게 한다.
                  <details className="dl-auditKept">
                    <summary>
                      그대로 지킨 문장 {groupItems.length}개 보기
                    </summary>
                    {list}
                  </details>
                ) : (
                  list
                )}
              </section>
            );
          })}
        </details>
      )}

      {canRestore && kept.length > 0 && (
        <div className="dl-rebuildBar" role="group" aria-label="다시 만들기">
          <p>
            {kept.length}개 문장을 원문 그대로 두고 개선 지침을 다시 만들어요.
            비교 횟수는 쓰지 않아요.
          </p>
          <div>
            <Btn disabled={busy} onClick={() => onRebuild(kept)}>
              반영해서 다시 만들기
            </Btn>
            <button
              type="button"
              className="dl-link"
              onClick={() => setKept([])}
            >
              선택 취소
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
