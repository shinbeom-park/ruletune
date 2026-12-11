"use client";

import { History, SquarePen } from "lucide-react";
import { useMemo, useSyncExternalStore } from "react";
import {
  conversationStorageSnapshot,
  parseConversations,
  subscribeConversations,
  type ConversationSnapshot,
} from "@/lib/compare/history";

const emptySnapshot = () => "[]";

export function useConversationHistory(key: string | undefined) {
  const stored = useSyncExternalStore(
    subscribeConversations,
    () => conversationStorageSnapshot(key),
    emptySnapshot,
  );
  return useMemo(() => parseConversations(stored), [stored]);
}

type HistorySidebarProps = {
  items: ConversationSnapshot[];
  selectedId: string;
  signedIn: boolean;
  disabled: boolean;
  startNew: () => void;
  restore: (item: ConversationSnapshot) => void;
};

const dateLabel = new Intl.DateTimeFormat("ko-KR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Asia/Seoul",
});

export function HistorySidebar({
  items,
  selectedId,
  signedIn,
  disabled,
  startNew,
  restore,
}: HistorySidebarProps) {
  return (
    <nav className="dl-historyNav" aria-label="대화 목록">
      <button
        className="dl-newThread"
        type="button"
        disabled={disabled}
        onClick={startNew}
      >
        <SquarePen size={17} aria-hidden="true" /> 새 채팅
      </button>
      <h2>
        <History size={16} aria-hidden="true" /> 이전 대화
      </h2>
      {!signedIn ? (
        <p className="dl-meta">
          로그인하면 이 브라우저의 대화를 다시 볼 수 있어요.
        </p>
      ) : items.length === 0 ? (
        <p className="dl-meta">아직 저장된 대화가 없어요.</p>
      ) : (
        <ul className="dl-historyItems">
          {items.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                aria-current={item.id === selectedId ? "true" : undefined}
                disabled={disabled}
                onClick={() => restore(item)}
              >
                <span>{item.wish.trim() || "맞춤 지침 대화"}</span>
                <time dateTime={new Date(item.savedAt).toISOString()}>
                  {dateLabel.format(item.savedAt)}
                </time>
              </button>
            </li>
          ))}
        </ul>
      )}
    </nav>
  );
}
