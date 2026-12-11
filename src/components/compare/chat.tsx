"use client";

import { ArrowUp, Check, ChevronRight, Copy } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

import type { VoiceState, VoiceTarget } from "@/components/compare/dictation";
import { MicButton } from "@/components/compare/parts";
import { LIMITS } from "@/lib/limits";

type ComposerProps = {
  target: VoiceTarget;
  label: string;
  placeholder: string;
  onSend: () => void;
  disabled?: boolean;
};

export function Composer({
  target,
  label,
  placeholder,
  onSend,
  disabled = false,
  text,
  voice,
  onChange,
  onPaste,
  voiceUnavailable,
  toggleVoice,
}: ComposerProps & {
  text: string;
  voice: VoiceState | null;
  onChange: (text: string) => void;
  onPaste?: () => void;
  voiceUnavailable?: boolean;
  toggleVoice: () => void;
}) {
  const listening = Boolean(voice && voice.phase !== "idle");
  const stopping = voice?.phase === "stopping";
  const canSend = !disabled && !listening && Boolean(text.trim());

  const field = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const input = field.current;
    if (!input || CSS.supports("field-sizing", "content")) return;
    input.style.height = "0px";
    input.style.height = `${input.scrollHeight}px`;
  }, [text]);

  return (
    <div className="dl-composerWrap">
      <form
        className="dl-composer"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSend) onSend();
        }}
      >
        <label className="sr-only" htmlFor={target}>
          {label}
        </label>
        <textarea
          id={target}
          ref={field}
          rows={1}
          maxLength={
            target === "instruction"
              ? LIMITS.maxOriginalChars
              : LIMITS.maxOtherInputChars
          }
          placeholder={placeholder}
          value={text}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          onPaste={onPaste}
          onKeyDown={(event) => {
            if (
              event.key === "Enter" &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing &&
              event.keyCode !== 229
            ) {
              event.preventDefault();
              if (canSend) onSend();
            }
          }}
        />
        <div className="dl-composerActions">
          {listening ? (
            <p className="dl-dictationStatus" role="status">
              {voice?.phase === "listening" ? (
                <span className="dl-dictationMeter" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              ) : null}
              {voice?.notice}
            </p>
          ) : null}
          <MicButton
            pressed={listening}
            unavailable={voiceUnavailable}
            disabled={disabled || stopping}
            onClick={toggleVoice}
          />
          <button
            className="dl-sendIcon"
            type="submit"
            aria-label="보내기"
            disabled={!canSend}
          >
            <ArrowUp size={20} strokeWidth={2.4} aria-hidden="true" />
          </button>
        </div>
      </form>
      <p className="dl-voiceNotice" role="status">
        {!listening ? voice?.notice : null}
      </p>
    </div>
  );
}

export function ThreadMessage({
  children,
  className,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <motion.div
      className={
        className ? `dl-threadMessage ${className}` : "dl-threadMessage"
      }
      initial={{ opacity: 0, y: 9 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{
        duration: reduceMotion ? 0 : 0.24,
        delay: reduceMotion ? 0 : delay,
      }}
    >
      {children}
    </motion.div>
  );
}

export function ChoiceList({
  label,
  hint,
  choices,
  direct,
  emphasis = false,
  chosen,
}: {
  label: string;
  /** 질문 아래에 붙는 한 줄 설명. 고르면 무슨 일이 생기는지 알려 준다. */
  hint?: string;
  choices: { text: string; note?: string; choose: () => void }[];
  direct?: () => void;
  /** 지금 사용자가 골라야 하는 목록이면 강조 틀과 「선택」 표식을 붙인다. */
  emphasis?: boolean;
  /** 이미 고른 문구. 주면 강조를 내리고 고른 줄을 표시한다. */
  chosen?: string;
}) {
  return (
    <div
      className="dl-choiceList"
      role="group"
      aria-label={label}
      data-act={emphasis && !chosen ? "" : undefined}
      data-chosen={chosen ? "" : undefined}
    >
      <p>
        {emphasis && (
          <span className="dl-actMark">{chosen ? "선택함" : "선택"}</span>
        )}
        {label}
      </p>
      {hint && <span className="dl-choiceHint">{hint}</span>}
      <ul>
        {choices.map(({ text, note, choose }, index) => (
          <li key={text}>
            <button
              type="button"
              aria-pressed={chosen ? chosen === text : undefined}
              onClick={choose}
            >
              <span className="dl-choiceLetter" aria-hidden="true">
                {String.fromCharCode(65 + index)}
              </span>
              {note ? (
                <span className="dl-choiceText">
                  <span>{text}</span>
                  <span className="dl-choiceNote">{note}</span>
                </span>
              ) : (
                <span>{text}</span>
              )}
              {chosen === text ? (
                <Check size={15} aria-hidden="true" />
              ) : (
                <ChevronRight size={15} aria-hidden="true" />
              )}
            </button>
          </li>
        ))}
      </ul>
      {direct ? (
        <button className="dl-choiceDirect" type="button" onClick={direct}>
          직접 입력하기
        </button>
      ) : null}
    </div>
  );
}

export function CopyableInstruction({
  text,
  label = "개선 지침",
  onCopy,
}: {
  text: string;
  label?: string;
  onCopy: () => void;
}) {
  const code = useRef<HTMLElement>(null);
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setFailed(false);
      onCopy();
    } catch {
      const selection = window.getSelection();
      if (selection && code.current) {
        const range = document.createRange();
        range.selectNodeContents(code.current);
        selection.removeAllRanges();
        selection.addRange(range);
      }
      setFailed(true);
    }
  }

  return (
    <div className="dl-instructionCode">
      <div className="dl-codeHeader">
        <span>{label}</span>
        <button
          type="button"
          onClick={() => void copy()}
          aria-label={copied ? "개선 지침 복사 완료" : "개선 지침 복사"}
        >
          {copied ? (
            <Check size={16} aria-hidden="true" />
          ) : (
            <Copy size={16} aria-hidden="true" />
          )}
          {copied ? "복사했어요" : "복사"}
        </button>
      </div>
      <pre>
        <code ref={code}>{text}</code>
      </pre>
      {failed ? (
        <p role="status">
          복사하지 못했어요. 선택한 본문을 직접 복사해 주세요.
        </p>
      ) : null}
    </div>
  );
}
