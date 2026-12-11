"use client";

import {
  Check,
  ChevronDown,
  Copy,
  PanelLeft,
  UserRound,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Comparison } from "@/components/compare/comparison";
import { UpgradeReport } from "@/components/compare/upgrade-report";
import {
  HistorySidebar,
  useConversationHistory,
} from "@/components/compare/history-sidebar";
import {
  ChoiceList,
  Composer,
  CopyableInstruction,
  ThreadMessage,
} from "@/components/compare/chat";
import {
  COMPARE_QUESTIONS,
  TARGET_COPY,
  TARGET_PICKER_LABEL,
} from "@/components/compare/copy";
import { useDictation } from "@/components/compare/dictation";
import { Btn, GoogleButton, Stars } from "@/components/compare/parts";
import { type VoiceTarget } from "@/components/compare/dictation";
import "@/components/compare/compare.css";
import { browserAuthOrigin } from "@/lib/auth-redirect";
import {
  compareErrorSchema,
  DEFAULT_COMPARE_TARGET,
  type CompareError,
  type CompareSurvey,
  type CompareTarget,
  type UpgradeTest,
} from "@/lib/compare/contract";
import {
  removeConversation,
  saveConversation,
  type ConversationSnapshot,
  type Improvement,
  type Round,
} from "@/lib/compare/history";
import { LIMITS } from "@/lib/limits";
import {
  collectReservedPlaceholders,
  createMaskDraft,
  getMaskPreview,
  mappingFromDraft,
  restorePlaceholders,
} from "@/lib/masking";
import {
  STARTER_BASIS,
  STARTER_LEAD,
  STARTERS,
} from "@/components/compare/starter";
import { trackEvent } from "@/lib/client-events";
import { createClient } from "@/lib/supabase/client";

type Account = {
  remaining: number;
  surveySubmitted: boolean;
  alertsOptIn: boolean;
  historyKey?: string;
};
type DisplayedImprovement = Improvement & { copyText: string };
type Receipt = { requestId: string; attemptId: string };
type ThreadEntry = { id: string; input: string } & (
  | { type: "comparison"; round: Round }
  | { type: "revision"; improvement: DisplayedImprovement }
  | { type: "sending" }
);
type Stage = "instruction" | "wish" | "question" | "refine";
type Work = {
  id: string;
  stage: Exclude<Stage, "instruction">;
  input: string;
  label: string;
};
type SurveySource = CompareSurvey["source"];
type DecisionChoice = "keep" | "improve" | "refine" | "new_question";
const DECISION_TEXT: Record<DecisionChoice, string> = {
  keep: "기존 지침 유지",
  improve: "개선 지침 쓰기",
  refine: "개선 지침 보완하기",
  new_question: "다른 질문으로 비교하기",
};
const { freeTurns, surveyBonusTurns } = LIMITS.compare;

const errorNotice: Record<CompareError["error"], string> = {
  disabled: "비교를 이용할 수 있는 환경에서 다시 열어 주세요.",
  unauthenticated: "로그인이 필요해요.",
  invalid: "입력 길이를 확인한 뒤 다시 보내 주세요.",
  sensitive_input:
    "가려지지 않은 개인정보가 있어요. 해당 부분을 지운 뒤 다시 보내 주세요.",
  not_instructions:
    "맞춤 지침이 아닌 것 같아요. AI에게 평소 바라는 답변 방식이나 나에 대한 정보를 적은 글을 붙여 넣어 주세요. 아직 지침이 없다면 아래 추천 지침으로 시작해 보세요.",
  capacity_closed: "베타 참여 정원이 찼어요.",
  turn_limit: "비교 횟수를 모두 썼어요.",
  budget_temporarily_blocked:
    "비교 요청이 몰렸어요. 잠시 뒤 다시 시도해 주세요.",
  budget_hard_stop: "이번 베타의 AI 사용 예산이 소진됐어요.",
  conflict: "다른 비교 요청을 처리하고 있어요. 잠시 뒤 다시 시도해 주세요.",
  provider_failure: "결과를 불러오지 못했어요. 다시 시도해 주세요.",
};

class CompareRequestError extends Error {
  constructor(readonly code: CompareError["error"]) {
    super(errorNotice[code]);
  }
}

async function call<T>(
  path: string,
  body?: object,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(path, {
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" }),
    signal,
  });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const parsed = compareErrorSchema.safeParse(data);
    throw new CompareRequestError(
      parsed.success ? parsed.data.error : "provider_failure",
    );
  }
  return data as T;
}

function errorMessage(error: unknown) {
  return error instanceof CompareRequestError
    ? error.message
    : errorNotice.provider_failure;
}

function RuleTuneMark() {
  return (
    <span className="dl-ruleTuneMark" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  );
}

/** 시작용 지침의 복사 버튼. 마우스를 올리거나 포커스하면 나타난다. 글자 그대로 복사한다. */
function StarterCopy({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  useEffect(() => {
    if (state === "idle") return;
    const timer = window.setTimeout(() => setState("idle"), 2_000);
    return () => window.clearTimeout(timer);
  }, [state]);
  return (
    <button
      type="button"
      className="dl-answerCopy"
      data-state={state}
      aria-label={state === "done" ? "지침 복사 완료" : "지침 복사"}
      onClick={() => {
        void navigator.clipboard
          .writeText(text)
          .then(() => setState("done"))
          .catch(() => setState("failed"));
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

const THINKING_LEGEND = [
  {
    group: "keep",
    chip: "그대로 지킨 것",
    text: "나만 줄 수 있는 정보와 취향이에요.",
  },
  {
    group: "refine",
    chip: "다듬은 것",
    text: "뜻은 그대로 두고 더 정확히 따르도록 고쳐요.",
  },
  {
    group: "remove",
    chip: "덜어 낸 것",
    text: "요즘 모델에는 필요 없거나 역효과가 나는 문장이에요.",
  },
] as const;

/** AI가 일하는 동안 보여 주는 화면. 읽고 있는 글이 천천히 깜빡이고, 지난 시간을 센다. */
function Thinking({
  title,
  hint,
  text,
  legend,
  onCancel,
}: {
  title: string;
  hint: string;
  text: string;
  legend: boolean;
  onCancel: () => void;
}) {
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const started = Date.now();
    const timer = window.setInterval(
      () => setElapsed(Math.floor((Date.now() - started) / 1_000)),
      1_000,
    );
    return () => window.clearInterval(timer);
  }, []);
  return (
    <ThreadMessage className="dl-thinking">
      <p className="dl-thinkingTitle" role="status">
        {title} <span className="dl-thinkingElapsed">{elapsed}초</span>
      </p>
      <p className="dl-meta">{hint}</p>
      <div className="dl-thinkingText" aria-hidden="true">
        {text
          .split("\n")
          .slice(0, 40)
          .map((line, index) => (
            <p key={index}>{line || " "}</p>
          ))}
      </div>
      {legend && (
        <ul className="dl-thinkingLegend" aria-label="진단에 붙는 표시">
          {THINKING_LEGEND.map((item) => (
            <li key={item.group}>
              <span className="dl-upgradeCounts">
                <span data-group={item.group}>{item.chip}</span>
              </span>
              {item.text}
            </li>
          ))}
        </ul>
      )}
      <Btn variant="secondary" onClick={onCancel}>
        취소
      </Btn>
    </ThreadMessage>
  );
}

export function LiveComparison({ privacyUrl }: { privacyUrl?: string }) {
  const [stage, setStage] = useState<Stage>("instruction");
  const [target, setTarget] = useState<CompareTarget>(DEFAULT_COMPARE_TARGET);
  const targetCopy = TARGET_COPY[target];
  const [conversationId, setConversationId] = useState("");
  const [account, setAccount] = useState<Account | null>(null);
  const [ready, setReady] = useState(false);
  const [input, setInput] = useState("");
  const [original, setOriginal] = useState("");
  const [wish, setWish] = useState("");
  const [firstImprovement, setFirstImprovement] =
    useState<DisplayedImprovement | null>(null);
  const [thread, setThread] = useState<ThreadEntry[]>([]);
  const lastRevision = thread.findLast((entry) => entry.type === "revision");
  const improvement = lastRevision?.improvement ?? firstImprovement;
  const lastComparison = thread.findLast(
    (entry) => entry.type === "comparison",
  );
  const hasComparison = Boolean(lastComparison);
  const preferences = [
    ...thread
      .flatMap((entry) => (entry.type === "revision" ? [entry.input] : []))
      .reverse(),
    wish,
  ].filter(Boolean);
  // 비교 뒤 「어느 지침을 쓰고 싶으세요?」에서 고른 답. 새 비교가 오면 다시 묻는다.
  const [decision, setDecision] = useState<{
    comparisonId: string;
    choice: DecisionChoice;
  } | null>(null);
  const currentDecision =
    decision && decision.comparisonId === lastComparison?.id
      ? decision.choice
      : null;
  // 「개선 지침 쓰기」나 복사 뒤 적용 방법을 펼쳐 둔다.
  const [applyOpen, setApplyOpen] = useState(false);
  // 화면 아래 가운데에 잠깐 뜨는 알림. 같은 문구를 다시 띄워도 새로 읽히도록 번호를 붙인다.
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const [pending, setPending] = useState<Receipt | null>(null);
  const [ackError, setAckError] = useState(false);
  const [notice, setNotice] = useState("");
  const [work, setWork] = useState<Work | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [alertsOptIn, setAlertsOptIn] = useState(false);
  const [surveySource, setSurveySource] = useState<SurveySource>("after_copy");
  const [stars, setStars] = useState<number | null>(null);
  const [opinion, setOpinion] = useState("");
  const [surveyBusy, setSurveyBusy] = useState(false);
  const [surveyError, setSurveyError] = useState("");
  const [surveyAlerts, setSurveyAlerts] = useState(false);
  const masking = useRef(new Map<string, string>());
  const request = useRef<AbortController | null>(null);
  const login = useRef<HTMLDialogElement>(null);
  const accountMenu = useRef<HTMLDetailsElement>(null);
  const survey = useRef<HTMLDialogElement>(null);
  const historyDialog = useRef<HTMLDialogElement>(null);
  const tail = useRef<HTMLDivElement>(null);
  // 결과 제목으로 데려간 비교. 같은 비교로 다시 끌어올리지 않는다.
  const landedComparison = useRef("");
  const dismissedSurvey = useRef(false);
  const copiedWhilePending = useRef(false);
  const authCleanup = useRef<(() => void) | null>(null);
  const {
    voice,
    toggle,
    cancel: cancelVoice,
  } = useDictation((target, text) => {
    setInput((value) =>
      [value.trimEnd(), text]
        .filter(Boolean)
        .join(" ")
        .slice(0, maxChars(target)),
    );
  });

  useEffect(() => {
    const controller = new AbortController();
    void call<Account>("/api/compare/account", undefined, controller.signal)
      .then(setAccount)
      .catch((error: unknown) => {
        if (
          !controller.signal.aborted &&
          !(
            error instanceof CompareRequestError &&
            error.code === "unauthenticated"
          )
        ) {
          setNotice(errorMessage(error));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setReady(true);
      });
    return () => {
      controller.abort();
      request.current?.abort();
      authCleanup.current?.();
      window.clearTimeout(toastTimer.current);
    };
  }, []);

  function showToast(text: string) {
    window.clearTimeout(toastTimer.current);
    setToast((current) => ({ id: (current?.id ?? 0) + 1, text }));
    toastTimer.current = window.setTimeout(() => setToast(null), 2_600);
  }

  const lastEntry = thread.at(-1);
  const newComparisonId =
    !work && lastEntry?.type === "comparison" ? lastEntry.id : "";
  useEffect(() => {
    if (stage === "instruction") return;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const behavior = reduced ? "instant" : "smooth";
    // 새 비교가 도착하면 끝이 아니라 개선 지침 답변의 시작으로 데려간다.
    const heading =
      newComparisonId && landedComparison.current !== newComparisonId
        ? document.getElementById(`improved-${newComparisonId}`)
        : null;
    if (heading) {
      landedComparison.current = newComparisonId;
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({ block: "start", behavior });
      return;
    }
    tail.current?.scrollIntoView({ block: "end", behavior });
  }, [stage, thread.length, improvement, work, newComparisonId]);

  useEffect(() => {
    function dismissOutside(event: PointerEvent | FocusEvent) {
      const menu = accountMenu.current;
      if (
        menu?.open &&
        event.target instanceof Node &&
        !menu.contains(event.target)
      ) {
        menu.open = false;
      }
    }

    function dismissOnEscape(event: KeyboardEvent) {
      const menu = accountMenu.current;
      if (event.key === "Escape" && menu?.open) {
        menu.open = false;
        menu.querySelector("summary")?.focus();
      }
    }

    document.addEventListener("pointerdown", dismissOutside);
    document.addEventListener("focusin", dismissOutside);
    document.addEventListener("keydown", dismissOnEscape);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside);
      document.removeEventListener("focusin", dismissOutside);
      document.removeEventListener("keydown", dismissOnEscape);
    };
  }, []);

  useEffect(() => {
    if (!pending || ackError) return;
    const controller = new AbortController();
    let frame = window.requestAnimationFrame(() => {
      frame = window.requestAnimationFrame(() => {
        void call<Account>("/api/compare/ack", pending, controller.signal)
          .then((state) => {
            setPending(null);
            setAccount((previous) => previous && { ...previous, ...state });
            if (copiedWhilePending.current) {
              copiedWhilePending.current = false;
              void call("/api/compare/copy", {}).catch(() => {});
            }
            if (
              state.remaining === 0 &&
              !state.surveySubmitted &&
              !survey.current?.open
            ) {
              setSurveySource("turn_limit");
              setSurveyError("");
              setSurveyAlerts(false);
              survey.current?.showModal();
            }
            // 설문까지 쓴 뒤 0회가 되면 대화 끝의 안내 패널(알림 동의)이 이어받는다.
          })
          .catch(() => {
            if (!controller.signal.aborted) setAckError(true);
          });
      });
    });
    return () => {
      window.cancelAnimationFrame(frame);
      controller.abort();
    };
  }, [pending, ackError]);

  const historyKey = account?.historyKey;
  const historyItems = useConversationHistory(historyKey);
  useEffect(() => {
    if (!historyKey || !original || !conversationId) return;
    saveConversation(historyKey, {
      id: conversationId,
      target,
      savedAt: Date.now(),
      original,
      wish,
      firstImprovement,
      thread: thread.filter((entry) => entry.type !== "sending"),
    });
  }, [
    historyKey,
    conversationId,
    target,
    original,
    wish,
    firstImprovement,
    thread,
  ]);

  function startNewConversation() {
    if (request.current || pending) return;
    cancelVoice();
    masking.current.clear();
    setConversationId("");
    setOriginal("");
    setWish("");
    setFirstImprovement(null);
    setThread([]);
    setApplyOpen(false);
    setInput("");
    setNotice("");
    setStage("instruction");
    historyDialog.current?.close();
    window.scrollTo(0, 0);
    requestAnimationFrame(() =>
      document.getElementById("instruction")?.focus({ preventScroll: true }),
    );
  }

  function restoreConversation(saved: ConversationSnapshot) {
    if (request.current || pending) return;
    cancelVoice();
    masking.current.clear();
    setConversationId(saved.id);
    setTarget(saved.target ?? DEFAULT_COMPARE_TARGET);
    setOriginal(saved.original);
    setWish(saved.wish);
    const stored = saved.firstImprovement;
    setFirstImprovement(
      stored && { ...stored, copyText: stored.improvedMasked },
    );
    setThread(
      saved.thread.map((entry) =>
        entry.type === "revision"
          ? {
              ...entry,
              improvement: {
                ...entry.improvement,
                copyText: entry.improvement.improvedMasked,
              },
            }
          : entry,
      ),
    );
    setInput("");
    setNotice("");
    setStage(
      saved.thread.some((entry) => entry.type === "comparison")
        ? "refine"
        : stored
          ? "question"
          : "wish",
    );
    historyDialog.current?.close();
  }

  function beginInstruction(text: string) {
    const masked = mask(text);
    if (masked.length > LIMITS.maxOriginalChars) {
      setNotice(
        "자동으로 가린 지침이 입력 한도를 넘었어요. 일부를 줄여 주세요.",
      );
      return;
    }
    const id = crypto.randomUUID();
    setConversationId(id);
    setOriginal(masked);
    setInput("");
    setStage("wish");
    // 답변 방식을 먼저 묻지 않는다. 붙여 넣으면 바로 진단한다.
    improve("", "first", { originalMasked: masked, conversationId: id });
  }

  function mask(text: string, keep = true) {
    const reserved = new Set([
      ...masking.current.keys(),
      ...collectReservedPlaceholders(original),
    ]);
    const draft = createMaskDraft(text.trim(), reserved);
    if (keep) {
      for (const [tag, value] of mappingFromDraft(draft))
        masking.current.set(tag, value);
    }
    return getMaskPreview(draft).masked;
  }

  async function saveAlerts(optIn: boolean) {
    const preference = await call<Account>("/api/compare/alerts", { optIn });
    setAccount(
      (current) =>
        current && { ...current, alertsOptIn: preference.alertsOptIn },
    );
  }

  async function signIn() {
    const popup = window.open("", "_blank", "popup,width=500,height=680");
    if (!popup) {
      setNotice("로그인을 이어가려면 브라우저에서 팝업을 허용해 주세요.");
      return;
    }
    popup.opener = null;
    const channel = new BroadcastChannel("ruletune-compare-auth");
    setSigningIn(true);
    setNotice("");
    let finished = false;
    const close = () => {
      window.clearInterval(watch);
      channel.close();
      authCleanup.current = null;
    };
    const complete = async () => {
      if (finished) return;
      finished = true;
      close();
      try {
        const state = await call<Account>("/api/compare/account");
        setAccount(state);
        login.current?.close();
        // 보내기를 눌러 로그인했다면 다시 누르지 않아도 바로 이어간다.
        if (input.trim()) beginInstruction(input);
        else
          document
            .getElementById("instruction")
            ?.focus({ preventScroll: true });
        if (alertsOptIn && !state.alertsOptIn) {
          await saveAlerts(true).catch(() => {
            setNotice(
              "알림 동의를 저장하지 못했어요. 계정 메뉴에서 다시 선택할 수 있어요.",
            );
          });
        }
      } catch (error) {
        setNotice(errorMessage(error));
      } finally {
        setSigningIn(false);
      }
    };
    const watch = window.setInterval(() => {
      if (popup.closed) void complete();
    }, 800);
    channel.onmessage = () => void complete();
    authCleanup.current = close;
    try {
      const origin = browserAuthOrigin(window.location.origin);
      const { data, error } = await createClient().auth.signInWithOAuth({
        provider: "google",
        options: {
          skipBrowserRedirect: true,
          redirectTo: `${origin}/api/auth/callback?next=/compare/auth-complete`,
        },
      });
      if (error || !data.url) throw new Error("oauth");
      popup.location.href = data.url;
    } catch {
      close();
      popup.close();
      setSigningIn(false);
      setNotice("Google 로그인을 시작하지 못했어요. 다시 시도해 주세요.");
    }
  }

  function openLogin() {
    cancelVoice();
    setNotice("");
    setAlertsOptIn(false);
    login.current?.showModal();
  }

  function focusTurnLimit() {
    const panel = document.getElementById("turn-limit");
    panel?.focus({ preventScroll: true });
    panel?.scrollIntoView({ block: "center", behavior: "instant" });
  }

  /** 횟수를 다 썼을 때: 설문 전이면 설문(+5회), 설문 뒤면 대화 끝 안내 패널로 */
  function handleTurnLimit() {
    if (account && !account.surveySubmitted) {
      showSurvey("turn_limit");
      return;
    }
    focusTurnLimit();
  }

  function run(message: Work, perform: (signal: AbortSignal) => Promise<void>) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    cancelVoice();
    setNotice("");
    setWork(message);
    void perform(controller.signal)
      .catch((error) => {
        if (!controller.signal.aborted) {
          setNotice(errorMessage(error));
          if (
            error instanceof CompareRequestError &&
            error.code === "turn_limit"
          ) {
            // 다른 탭에서 횟수를 다 쓴 경우처럼 화면 값이 오래됐을 수 있다.
            setAccount((previous) => previous && { ...previous, remaining: 0 });
            requestAnimationFrame(handleTurnLimit);
          }
        }
      })
      .finally(() => {
        if (request.current === controller) {
          request.current = null;
          setWork(null);
        }
      });
  }

  /**
   * first: 붙여 넣은 지침을 처음 진단하고 다시 쓴다.
   * refine: 비교 뒤 보완 요청을 반영하고 같은 질문으로 다시 비교한다(1회 사용).
   * rebuild: 진단에서 되살린 문장을 원문 그대로 두고 다시 만든다(횟수 쓰지 않음).
   */
  function improve(
    text: string,
    mode: "first" | "refine" | "rebuild" = "first",
    extra: {
      originalMasked?: string;
      keep?: string[];
      conversationId?: string;
    } = {},
  ) {
    if (request.current || pending) return;
    const refine = mode === "refine";
    if (refine && lastComparison && account?.remaining === 0) {
      if (!account.surveySubmitted) showSurvey("turn_limit");
      else focusTurnLimit();
      return;
    }
    const base = extra.originalMasked ?? original;
    const masked =
      mode === "rebuild"
        ? `진단에서 고른 ${extra.keep?.length ?? 0}개 문장을 원문 그대로 두고 다시 만들어 주세요.`
        : mask(text);
    const id = crypto.randomUUID();
    run(
      {
        id,
        input: masked,
        stage: mode === "first" ? "wish" : "refine",
        label:
          mode === "first"
            ? "지침을 한 줄씩 진단하고 다시 쓰고 있어요…"
            : mode === "rebuild"
              ? "고른 문장을 지키며 다시 만들고 있어요…"
              : "지침을 보완하고 있어요…",
      },
      async (signal) => {
        let result: Improvement;
        try {
          result = await call<Improvement>(
            "/api/ai/improve",
            {
              target,
              originalMasked: base,
              ...(mode !== "rebuild" && masked && { wishMasked: masked }),
              ...(mode !== "first" &&
                improvement && { previousMasked: improvement.improvedMasked }),
              ...(mode === "rebuild" && { keepVerbatim: extra.keep }),
            },
            signal,
          );
        } catch (error) {
          // 맞춤 지침이 아닌 글이면 대화를 만들지 않고 첫 화면으로 돌려보낸다. 붙여 넣은 글은 그대로 둔다.
          if (
            mode === "first" &&
            error instanceof CompareRequestError &&
            error.code === "not_instructions"
          ) {
            if (historyKey && extra.conversationId)
              removeConversation(historyKey, extra.conversationId);
            setInput(restorePlaceholders(base, masking.current).text);
            masking.current.clear();
            setConversationId("");
            setOriginal("");
            setStage("instruction");
            setNotice(errorNotice.not_instructions);
            return;
          }
          throw error;
        }
        if (signal.aborted) return;
        const displayed = {
          ...result,
          copyText: restorePlaceholders(result.improvedMasked, masking.current)
            .text,
        };
        setApplyOpen(false);
        if (mode !== "first") {
          setThread((items) => [
            ...items,
            { type: "revision", id, input: masked, improvement: displayed },
          ]);
        } else {
          setWish(masked);
          setFirstImprovement(displayed);
        }
        setInput("");
        setStage("question");

        if (refine && lastComparison) {
          const question = lastComparison.input;
          const compareId = crypto.randomUUID();
          setWork({
            id: compareId,
            input: question,
            stage: "question",
            label: "같은 질문으로 다시 비교하고 있어요…",
          });
          await performComparison({
            id: compareId,
            question,
            version: displayed,
            preferences: [masked, ...preferences],
            previousAnswers: lastComparison.round.answers,
            watch: lastComparison.round.watch,
            signal,
          });
        }
      },
    );
  }

  async function performComparison({
    id,
    question,
    version,
    preferences: roundPreferences,
    previousAnswers,
    watch,
    signal,
  }: {
    id: string;
    question: string;
    version: DisplayedImprovement;
    preferences: string[];
    previousAnswers?: Round["answers"];
    watch?: string;
    signal: AbortSignal;
  }) {
    const result = await call<Omit<Round, "changes" | "preferences" | "watch">>(
      "/api/compare",
      {
        requestId: id,
        target,
        originalMasked: original,
        improvedMasked: version.improvedMasked,
        questionMasked: question,
        ...(previousAnswers && { previousAnswers }),
      },
      signal,
    );
    if (signal.aborted) return;
    setThread((items) => [
      ...items,
      {
        type: "comparison",
        id,
        input: question,
        round: {
          ...result,
          changes: version.changes,
          preferences: roundPreferences,
          ...(watch && { watch }),
        },
      },
    ]);
    setPending({ requestId: result.requestId, attemptId: result.attemptId });
    setAckError(false);
    setInput("");
    setStage("refine");
  }

  function compare(
    text: string,
    previousAnswers?: Round["answers"],
    watch?: string,
  ) {
    if (!improvement || pending || request.current || !text.trim()) return;
    if (account?.remaining === 0) {
      handleTurnLimit();
      return;
    }
    const question = previousAnswers ? text : mask(text);
    const id = crypto.randomUUID();
    run(
      {
        id,
        input: question,
        stage: "question",
        label: "두 지침으로 답변을 만들고 있어요…",
      },
      (signal) =>
        performComparison({
          id,
          question,
          version: improvement,
          preferences,
          previousAnswers,
          watch,
          signal,
        }),
    );
  }

  function decide(choice: DecisionChoice) {
    if (!lastComparison) return;
    if (currentDecision === choice) return;
    setDecision({ comparisonId: lastComparison.id, choice });
    void trackEvent("compare_decision", conversationId, {
      choice,
      target_service: target,
    });
  }

  /** 「개선 지침 쓰기」: 화면을 옮기지 않고 바로 복사한 뒤, 고른 자리 아래에 적용 방법을 보여 준다. */
  function chooseImprovement() {
    if (!improvement) return;
    setNotice("");
    void navigator.clipboard
      .writeText(improvement.copyText)
      .then(() => {
        showToast("개선 지침을 복사했어요");
        // 위쪽 적용 안내는 펼치지 않는다. 펼치면 화면이 밀린다. 안내는 고른 자리 아래에 보여 준다.
        recordCopy(false);
      })
      .catch(() => {
        // 복사 권한이 없으면 지침이 있는 곳으로 데려가 직접 복사하게 한다.
        showToast("복사하지 못했어요. 위의 복사 버튼을 눌러 주세요");
        setApplyOpen(true);
        const heading = document.getElementById("current-instruction");
        heading?.focus({ preventScroll: true });
        heading?.scrollIntoView({ block: "start", behavior: "instant" });
      });
  }

  function chooseDecision(choice: DecisionChoice) {
    decide(choice);
    cancelVoice();
    if (choice === "keep") {
      setNotice("기존 지침을 그대로 쓰면 돼요.");
      showSurvey("after_decision");
      return;
    }
    if (choice === "improve") {
      chooseImprovement();
      return;
    }
    const next = choice === "refine" ? "refine" : "question";
    setInput("");
    setStage(next);
    requestAnimationFrame(() => document.getElementById(next)?.focus());
  }

  function showSurvey(source: SurveySource) {
    const dialog = survey.current;
    if (!account || !dialog || dialog.open) return;
    if (account.surveySubmitted) return;
    setSurveySource(source);
    setSurveyError("");
    setSurveyAlerts(false);
    dialog.showModal();
  }

  function dismissSurvey() {
    if (surveySource !== "turn_limit") dismissedSurvey.current = true;
    survey.current?.close();
  }

  function recordCopy(current: boolean) {
    if (pending) copiedWhilePending.current = true;
    else if (hasComparison) void call("/api/compare/copy", {}).catch(() => {});
    if (current) setApplyOpen(true);
  }

  function confirmApplied() {
    setNotice(
      `${targetCopy.service}에 적용했다면 이제 평소처럼 질문해 보세요.`,
    );
    if (!dismissedSurvey.current) showSurvey("after_copy");
  }

  async function submitSurvey() {
    if (
      !account ||
      account.surveySubmitted ||
      stars === null ||
      surveyBusy ||
      pending
    )
      return;
    setSurveyBusy(true);
    setSurveyError("");
    try {
      const updated = await call<Account>("/api/compare/survey", {
        stars,
        source: surveySource,
        opinion: mask(opinion, false),
      });
      setAccount((previous) => previous && { ...previous, ...updated });
      setOpinion("");
      survey.current?.close();
      setNotice(`고마워요. 무료 비교 ${surveyBonusTurns}회를 추가했어요.`);
      if (surveyAlerts && !updated.alertsOptIn) {
        try {
          await saveAlerts(true);
        } catch {
          setNotice(
            `무료 비교 ${surveyBonusTurns}회를 추가했어요. 알림 동의는 계정 메뉴에서 다시 선택할 수 있어요.`,
          );
        }
      }
    } catch (error) {
      setSurveyError(errorMessage(error));
    } finally {
      setSurveyBusy(false);
    }
  }

  function send() {
    if (!input.trim() || !ready) return;
    if (stage === "instruction") {
      setNotice("");
      if (account) beginInstruction(input);
      else openLogin();
    } else if (stage === "question") compare(input);
    else if (stage === "refine") improve(input, "refine");
  }

  const initial = stage === "instruction";
  const turnsLeft = (account?.remaining ?? 0) > 0;
  // 비교 뒤에는 「보완하기」나 「다른 질문」을 골랐을 때만 입력창을 다시 연다.
  const showComposer =
    (stage !== "wish" && !hasComparison) ||
    currentDecision === "refine" ||
    currentDecision === "new_question" ||
    lastEntry?.type === "revision";
  const turnHint =
    account && (stage === "question" || stage === "refine")
      ? stage === "refine"
        ? `보내면 같은 질문으로 다시 비교하고 비교 1회를 써요. 남은 비교 ${account.remaining}회.`
        : `질문을 보내면 비교 1회를 써요. 남은 비교 ${account.remaining}회.`
      : "";
  const label =
    stage === "instruction"
      ? "지금 쓰는 맞춤 지침"
      : stage === "wish"
        ? "원하는 답변 방식"
        : stage === "refine"
          ? "보완할 내용"
          : "비교할 질문";
  const composer = (
    <Composer
      target={stage}
      label={label}
      placeholder={
        stage === "instruction"
          ? targetCopy.placeholder
          : stage === "refine"
            ? "같은 질문의 답변에서 바꾸고 싶은 점을 적어 주세요"
            : `${label}을 적어 주세요`
      }
      text={input}
      voice={voice?.target === stage ? voice : null}
      disabled={
        !ready ||
        Boolean(work || pending) ||
        (stage === "question" && account?.remaining === 0)
      }
      onChange={setInput}
      toggleVoice={() => toggle(stage)}
      onSend={send}
    />
  );
  const showNotice = notice && (
    <p role="status" className="dl-meta">
      {notice}
    </p>
  );
  function instructionBlock(
    version: DisplayedImprovement,
    isRevision = false,
    entryId = "first",
  ) {
    const current = version === improvement;
    const applyGuide = (
      <details
        className="dl-chatDisclosure dl-applyGuide"
        {...(current && {
          open: applyOpen,
          onToggle: (event: React.SyntheticEvent<HTMLDetailsElement>) =>
            setApplyOpen(event.currentTarget.open),
        })}
      >
        <summary>{targetCopy.applySummary}</summary>
        <ol>
          {targetCopy.applySteps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        {current && (
          <Btn variant="secondary" onClick={confirmApplied}>
            적용했어요
          </Btn>
        )}
      </details>
    );
    return (
      <ThreadMessage className="dl-assistantMessage">
        <UpgradeReport
          id={current ? "current-instruction" : `instruction-${entryId}`}
          title={
            isRevision
              ? "지침을 다시 만들었어요"
              : version.improvedMasked === original
                ? "지금 지침이 이미 잘 맞아요"
                : "지침을 진단하고 다시 썼어요"
          }
          improvement={version}
          originalLength={original.length}
          target={target}
          isCurrent={current}
          busy={Boolean(work || pending)}
          onRebuild={(keep) => improve("", "rebuild", { keep })}
          instruction={
            <>
              {!isRevision &&
                stage === "question" &&
                !hasComparison &&
                !work &&
                (account?.remaining ?? 0) > 0 && (
                  <p className="dl-meta dl-nextHint">
                    복사해서 바로 써도 되고, 아래 질문으로 두 지침의 답변을 먼저
                    비교해 볼 수도 있어요.
                  </p>
                )}
              <CopyableInstruction
                text={version.copyText}
                onCopy={() => {
                  recordCopy(current);
                  showToast("개선 지침을 복사했어요");
                }}
              />
              {applyGuide}
            </>
          }
        />
      </ThreadMessage>
    );
  }

  /** 그 비교에 쓴 개선 지침이 원문에서 무엇을 줄였는지. 화면에 보이는 숫자는 모두 여기서 센다. */
  function gainOf(entryId: string) {
    const index = thread.findIndex((entry) => entry.id === entryId);
    const revision = thread
      .slice(0, Math.max(index, 0))
      .findLast((entry) => entry.type === "revision");
    const version =
      revision?.type === "revision" ? revision.improvement : firstImprovement;
    if (!version) return undefined;
    const audit = version.audit ?? [];
    const count = (action: string) =>
      audit.filter((item) => item.action === action).length;
    return {
      before: original.length,
      after: version.improvedMasked.length,
      removed: count("remove"),
      merged: count("merge"),
      refined: count("rewrite"),
    };
  }

  // 엔진이 지침에 맞춰 만든 질문을 먼저 쓴다. 이전 기록이나 실패 시에는 기본 예시 질문을 쓴다.
  const tests: readonly UpgradeTest[] = improvement?.tests?.length
    ? improvement.tests
    : (improvement?.testQuestions?.length
        ? improvement.testQuestions
        : COMPARE_QUESTIONS
      ).map((question) => ({ question, watch: "" }));
  const testChoices = (skip?: string) =>
    tests
      .filter(({ question }) => question !== skip)
      .map(({ question, watch }) => ({
        text: question,
        ...(watch && { note: watch }),
        choose: () => compare(question, undefined, watch || undefined),
      }));

  const sentWish = work?.stage === "wish" ? work.input : wish;
  const entries: ThreadEntry[] =
    work && work.stage !== "wish" && thread.at(-1)?.id !== work.id
      ? [...thread, { type: "sending", id: work.id, input: work.input }]
      : thread;

  const historySidebar = (
    <HistorySidebar
      items={historyItems}
      selectedId={conversationId}
      signedIn={Boolean(historyKey)}
      disabled={Boolean(work || pending)}
      startNew={startNewConversation}
      restore={restoreConversation}
    />
  );

  return (
    <div
      className="dl-root dl-compareLayout"
      data-theme="dark"
      data-screen={initial ? "s1" : "s3"}
    >
      <header className="dl-header">
        <div className="dl-headerInner">
          <div className="dl-headerActions">
            <button
              className="dl-mobileHistory"
              type="button"
              aria-label="대화 기록"
              aria-haspopup="dialog"
              onClick={() => historyDialog.current?.showModal()}
            >
              <PanelLeft size={20} aria-hidden="true" />
            </button>
            <a
              className="dl-ruleTuneHome"
              href="/compare"
              aria-label="RuleTune 홈"
            >
              <RuleTuneMark />
              <span>RuleTune</span>
            </a>
          </div>
          {account ? (
            <details ref={accountMenu} className="dl-account dl-liveAccount">
              <summary aria-label="로그인된 계정">
                <span className="dl-liveAvatar">
                  <UserRound size={17} strokeWidth={1.8} aria-hidden="true" />
                </span>
                <span>내 계정</span>
                <ChevronDown
                  className="dl-accountChevron"
                  size={14}
                  aria-hidden="true"
                />
              </summary>
              <div className="dl-menu">
                <button
                  type="button"
                  onClick={() => {
                    void saveAlerts(!account.alertsOptIn).catch((error) =>
                      setNotice(errorMessage(error)),
                    );
                  }}
                >
                  {account.alertsOptIn
                    ? "알림 이메일 수신 끄기"
                    : "알림 이메일 수신 동의"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void createClient()
                      .auth.signOut()
                      .then(({ error }) => {
                        if (error)
                          setNotice(
                            "로그아웃하지 못했어요. 다시 시도해 주세요.",
                          );
                        else window.location.reload();
                      });
                  }}
                >
                  로그아웃
                </button>
              </div>
            </details>
          ) : (
            <div className="dl-googleSlot">
              <GoogleButton busy={signingIn} onClick={openLogin} />
              {privacyUrl && (
                <a className="dl-link dl-privacyNear" href={privacyUrl}>
                  개인정보 처리방침
                </a>
              )}
            </div>
          )}
        </div>
      </header>
      <aside className="dl-historySidebar">{historySidebar}</aside>
      <main className="dl-wrap">
        {initial ? (
          <section className="dl-chatHome">
            <div className="dl-chatWelcome">
              <h1>예전에 써 둔 지침, 최신 모델에 맞게 다시 써 드려요</h1>
              <p>
                나만의 정보와 취향은 지키고, 예전 모델을 위해 넣었던 요령은 덜어
                내요. 한 줄씩 진단한 뒤 같은 질문으로 효과를 비교해 보세요.
              </p>
            </div>
            <div
              className="dl-themeRow dl-targetPicker"
              role="radiogroup"
              aria-label={TARGET_PICKER_LABEL}
            >
              {(Object.keys(TARGET_COPY) as CompareTarget[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  className="dl-targetOption"
                  aria-checked={target === id}
                  tabIndex={target === id ? 0 : -1}
                  disabled={Boolean(work || pending)}
                  onClick={() => setTarget(id)}
                  onKeyDown={(event) => {
                    if (
                      ![
                        "ArrowLeft",
                        "ArrowRight",
                        "ArrowUp",
                        "ArrowDown",
                      ].includes(event.key)
                    )
                      return;
                    event.preventDefault();
                    const ids = Object.keys(TARGET_COPY) as CompareTarget[];
                    const step = ["ArrowLeft", "ArrowUp"].includes(event.key)
                      ? -1
                      : 1;
                    const next =
                      ids[(ids.indexOf(id) + step + ids.length) % ids.length];
                    setTarget(next);
                    (
                      event.currentTarget.parentElement?.querySelector(
                        `[data-target="${next}"]`,
                      ) as HTMLButtonElement | null
                    )?.focus();
                  }}
                  data-target={id}
                >
                  {TARGET_COPY[id].label}
                </button>
              ))}
            </div>
            {composer}
            <div className="dl-chatSupport">
              <details className="dl-chatDisclosure">
                <summary>맞춤 지침은 어디에 있나요?</summary>
                <p>{targetCopy.inputGuide}</p>
              </details>
              <p>
                {account
                  ? `남은 비교 ${account.remaining}회`
                  : "보내기를 누르면 Google 로그인 뒤 바로 이어져요."}
              </p>
            </div>
            {!privacyUrl && (
              <p className="dl-meta">
                검토용 프리뷰예요. 예시 지침으로 테스트해 주세요.
              </p>
            )}
            {showNotice}
          </section>
        ) : null}
        {initial ? (
          <section className="dl-starter" aria-labelledby="starter-title">
            <h2 id="starter-title">아직 {targetCopy.label} 지침이 없나요?</h2>
            <p className="dl-meta">{STARTER_LEAD}</p>
            {STARTERS[target].note && (
              <p className="dl-starterNote">{STARTERS[target].note}</p>
            )}
            <div className="dl-starterCode dl-answerCard">
              <StarterCopy key={target} text={STARTERS[target].text} />
              <pre>
                <code>{STARTERS[target].text}</code>
              </pre>
            </div>
            <details className="dl-chatDisclosure">
              <summary>왜 이렇게 썼나요?</summary>
              <ul className="dl-starterWhy">
                {STARTERS[target].why.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              <p>{STARTER_BASIS}</p>
            </details>
          </section>
        ) : (
          <section className="dl-conversation">
            <ThreadMessage className="dl-chatRound">
              <details id="original-instructions" className="dl-chatUser" open>
                <summary>기존 지침</summary>
                <p>{original}</p>
                <button
                  type="button"
                  className="dl-link dl-originalCopy"
                  onClick={() => {
                    void navigator.clipboard
                      .writeText(
                        restorePlaceholders(original, masking.current).text,
                      )
                      .then(() => showToast("기존 지침을 복사했어요"))
                      .catch(() =>
                        setNotice(
                          "복사하지 못했어요. 지침을 선택해 직접 복사해 주세요.",
                        ),
                      );
                  }}
                >
                  기존 지침 복사
                </button>
              </details>
            </ThreadMessage>
            {sentWish && (
              <ThreadMessage className="dl-chatRound">
                <p className="dl-chatUser">{sentWish}</p>
              </ThreadMessage>
            )}
            {stage === "wish" && !work && !firstImprovement && (
              <ThreadMessage className="dl-assistantMessage">
                <p>지침을 진단하지 못했어요. 비교 횟수는 쓰지 않았어요.</p>
                <div className="dl-composeModes">
                  <Btn onClick={() => improve("", "first", { conversationId })}>
                    다시 진단하기
                  </Btn>
                  <button
                    type="button"
                    className="dl-link"
                    onClick={startNewConversation}
                  >
                    지침 다시 붙여 넣기
                  </button>
                </div>
              </ThreadMessage>
            )}
            {firstImprovement && instructionBlock(firstImprovement)}
            {entries.map((entry) => (
              <div key={entry.id} className="dl-chatRound">
                <ThreadMessage className="dl-chatRound">
                  <p className="dl-chatUser">{entry.input}</p>
                </ThreadMessage>
                {entry.type === "comparison" && (
                  <Comparison
                    id={entry.id}
                    serviceLabel={targetCopy.service}
                    answers={entry.round.answers}
                    notes={entry.round.notes}
                    verdict={entry.round.verdict}
                    watch={entry.round.watch}
                    gain={gainOf(entry.id)}
                  />
                )}
                {entry.type === "revision" &&
                  instructionBlock(entry.improvement, true, entry.id)}
              </div>
            ))}
            {stage === "question" &&
              !hasComparison &&
              !work &&
              !pending &&
              (account?.remaining ?? 0) > 0 && (
                <ChoiceList
                  emphasis
                  label="개선 지침으로 답변이 어떻게 달라지는지 볼까요?"
                  hint="질문을 하나 고르면 기존 지침과 개선 지침의 답변을 나란히 보여 드려요."
                  choices={testChoices()}
                  direct={() => document.getElementById(stage)?.focus()}
                />
              )}
            {hasComparison && !work && !pending && (
              <ChoiceList
                emphasis
                label="어느 지침을 쓰고 싶으세요?"
                chosen={
                  currentDecision ? DECISION_TEXT[currentDecision] : undefined
                }
                choices={[
                  {
                    text: DECISION_TEXT.keep,
                    choose: () => chooseDecision("keep"),
                  },
                  {
                    text: DECISION_TEXT.improve,
                    choose: () => chooseDecision("improve"),
                  },
                  ...(turnsLeft
                    ? [
                        {
                          text: DECISION_TEXT.refine,
                          choose: () => chooseDecision("refine"),
                        },
                        {
                          text: DECISION_TEXT.new_question,
                          choose: () => chooseDecision("new_question"),
                        },
                      ]
                    : []),
                ]}
              />
            )}
            {currentDecision === "improve" && !work && !pending && (
              <section
                className="dl-applyInline"
                aria-label={targetCopy.applySummary}
              >
                <h3>복사한 개선 지침을 여기에 붙여 넣으세요</h3>
                <ol>
                  {targetCopy.applySteps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
                <Btn variant="secondary" onClick={confirmApplied}>
                  적용했어요
                </Btn>
              </section>
            )}
            {currentDecision === "new_question" && !work && !pending && (
              <ChoiceList
                label="다른 질문으로 비교하기"
                hint="고르면 두 지침의 답변을 다시 나란히 보여 드려요."
                choices={testChoices(lastComparison?.input)}
                direct={() => document.getElementById("question")?.focus()}
              />
            )}
            {!work && !pending && lastComparison && (
              <div
                className="dl-composeModes"
                role="group"
                aria-label="다음 대화"
              >
                <a
                  className="dl-link dl-historyLink"
                  href="#original-instructions"
                >
                  기존 지침 보기
                </a>
                {stage === "question" && lastEntry?.type === "revision" && (
                  <Btn
                    variant="secondary"
                    onClick={() =>
                      compare(
                        lastComparison.input,
                        lastComparison.round.answers,
                      )
                    }
                  >
                    이전 질문 다시 비교
                  </Btn>
                )}
              </div>
            )}
            {!work && showComposer && composer}
            {!work && showComposer && turnHint && (
              <p className="dl-meta dl-turnHint">{turnHint}</p>
            )}
            {work && (
              <Thinking
                key={work.id}
                title={work.label.replace(/…$/, "")}
                hint={
                  work.stage === "question"
                    ? "같은 질문에 두 지침으로 각각 답을 쓰고 있어요. 길면 1분쯤 걸려요."
                    : "문장마다 지킬지, 다듬을지, 덜어 낼지 정하고 있어요. 길면 1분쯤 걸려요."
                }
                text={
                  work.stage === "question"
                    ? (improvement?.copyText ?? original)
                    : original
                }
                legend={work.stage !== "question"}
                onCancel={() => {
                  request.current?.abort();
                  setNotice("취소했어요. 비교 횟수는 줄지 않았어요.");
                }}
              />
            )}
            {ackError && (
              <div role="status">
                <p>비교 횟수를 갱신하지 못했어요.</p>
                <Btn variant="secondary" onClick={() => setAckError(false)}>
                  다시 확인하기
                </Btn>
              </div>
            )}
            {account &&
              account.remaining > 0 &&
              !(showComposer && turnHint) && (
                <p className="dl-meta">남은 비교 {account.remaining}회</p>
              )}
            {account?.remaining === 0 && !pending && (
              <section
                id="turn-limit"
                tabIndex={-1}
                className="dl-turnLimit"
                aria-labelledby="turn-limit-title"
              >
                <h2 id="turn-limit-title" className="dl-h3">
                  비교 횟수를 모두 썼어요
                </h2>
                {!account.surveySubmitted ? (
                  <>
                    <p>
                      만족도 조사에 답하면 무료 비교 {surveyBonusTurns}회를 더
                      드려요. 계정당 한 번 받을 수 있어요.
                    </p>
                    <Btn onClick={() => showSurvey("turn_limit")}>
                      만족도 조사하고 {surveyBonusTurns}회 받기
                    </Btn>
                  </>
                ) : !account.alertsOptIn ? (
                  <>
                    <p>
                      지금 만든 개선 지침은 위에서 복사해 계속 쓸 수 있어요.
                      정식 출시와 업데이트 소식을 이메일로 받아 보시겠어요?
                    </p>
                    <Btn
                      onClick={() =>
                        void saveAlerts(true)
                          .then(() =>
                            setNotice(
                              "출시·업데이트 소식을 이메일로 보내 드릴게요.",
                            ),
                          )
                          .catch(() =>
                            setNotice(
                              "알림 동의를 저장하지 못했어요. 다시 시도해 주세요.",
                            ),
                          )
                      }
                    >
                      출시·업데이트 소식 받기
                    </Btn>
                    <p className="dl-meta">
                      선택 사항이에요. 광고성 안내가 포함될 수 있고, 계정
                      메뉴에서 언제든 끌 수 있어요.
                    </p>
                  </>
                ) : (
                  <p>
                    출시·업데이트 소식을 이메일로 보내 드릴게요. 지금 만든 개선
                    지침은 위에서 복사해 계속 쓸 수 있어요.
                  </p>
                )}
              </section>
            )}
            {showNotice}
            <div ref={tail} className="dl-conversationTail" />
          </section>
        )}
      </main>
      <div className="dl-toastRegion" role="status" aria-live="polite">
        {toast && (
          <p key={toast.id} className="dl-toast">
            {toast.text}
          </p>
        )}
      </div>
      <dialog
        ref={historyDialog}
        className="dl-dialog dl-historyDialog"
        aria-labelledby="compare-history"
      >
        <form method="dialog" className="dl-loginHeader">
          <h2 id="compare-history" className="dl-h2">
            대화 기록
          </h2>
          <button className="dl-composerIcon" aria-label="대화 기록 닫기">
            ×
          </button>
        </form>
        {historySidebar}
      </dialog>
      <dialog
        ref={login}
        className="dl-dialog dl-loginDialog"
        aria-labelledby="compare-login"
      >
        <form method="dialog" className="dl-loginHeader">
          <h2 id="compare-login" className="dl-h2">
            로그인하고 무료로 {freeTurns}번 비교해요
          </h2>
          <button className="dl-composerIcon" aria-label="로그인 창 닫기">
            ×
          </button>
        </form>
        <p>Google 계정의 이메일을 서비스 이용에 사용해요.</p>
        {privacyUrl && (
          <a className="dl-link" href={privacyUrl}>
            개인정보 처리방침
          </a>
        )}
        <label className="dl-row">
          <input
            type="checkbox"
            className="dl-check"
            checked={alertsOptIn}
            onChange={(event) => setAlertsOptIn(event.target.checked)}
          />
          <span>출시·업데이트 알림 이메일 수신 (선택)</span>
        </label>
        <p className="dl-meta">
          광고성 안내가 포함될 수 있어요. 계정에서 언제든 끌 수 있어요.
        </p>
        {showNotice}
        <GoogleButton busy={signingIn} onClick={() => void signIn()} />
      </dialog>
      <dialog
        ref={survey}
        className="dl-dialog dl-surveyDialog"
        aria-labelledby="compare-survey"
        onCancel={(event) => {
          event.preventDefault();
          if (!surveyBusy) dismissSurvey();
        }}
      >
        <div className="dl-surveyHeader">
          <h2 id="compare-survey" className="dl-h2">
            만족도 조사 · 무료 비교 {surveyBonusTurns}회
          </h2>
          <button
            type="button"
            className="dl-composerIcon"
            aria-label="만족도 조사 닫기"
            disabled={surveyBusy}
            onClick={dismissSurvey}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>
        {surveySource === "turn_limit" && <p>남은 비교 횟수를 모두 썼어요.</p>}
        <p>
          별점을 남기면 무료 비교 {surveyBonusTurns}회를 추가로 드려요. 계정당
          한 번 받을 수 있어요.
        </p>
        <form
          className="dl-surveyForm"
          onSubmit={(event) => {
            event.preventDefault();
            void submitSurvey();
          }}
        >
          <Stars value={stars} onChange={setStars} />
          <label htmlFor="compare-opinion">
            좋았던 점이나 아쉬웠던 점, 바라는 점을 적어 주세요. (선택)
          </label>
          <textarea
            id="compare-opinion"
            className="dl-field dl-surveyComment"
            maxLength={LIMITS.maxOtherInputChars}
            value={opinion}
            onChange={(event) => setOpinion(event.target.value)}
          />
          {account && !account.alertsOptIn && (
            <div>
              <label className="dl-row">
                <input
                  type="checkbox"
                  className="dl-check"
                  checked={surveyAlerts}
                  onChange={(event) => setSurveyAlerts(event.target.checked)}
                />
                <span>출시·업데이트 알림 이메일 수신 (선택)</span>
              </label>
              <p className="dl-meta">
                광고성 안내가 포함될 수 있어요. 계정 메뉴에서 언제든 끌 수
                있어요.
              </p>
            </div>
          )}
          {surveyError && <p role="alert">{surveyError}</p>}
          <div className="dl-surveyActions">
            <Btn
              type="button"
              variant="secondary"
              disabled={surveyBusy}
              onClick={dismissSurvey}
            >
              건너뛰기
            </Btn>
            <Btn
              type="submit"
              disabled={stars === null || surveyBusy || !!pending}
            >
              제출하고 {surveyBonusTurns}회 받기
            </Btn>
          </div>
        </form>
      </dialog>
    </div>
  );
}

function maxChars(target: VoiceTarget) {
  return target === "instruction"
    ? LIMITS.maxOriginalChars
    : LIMITS.maxOtherInputChars;
}
