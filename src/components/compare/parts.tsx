"use client";

import { Mic, Square, Star } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

import { useRef } from "react";

import {
  STAR_HELP,
  STAR_LABEL,
  SURVEY_QUESTION,
} from "@/components/compare/copy";
import "@/components/compare/compare.css";
import { Button } from "@/components/ui/button";

export function Btn({
  className,
  variant = "default",
  ...props
}: React.ComponentProps<typeof Button>) {
  return (
    <Button
      variant={variant}
      className={`dl-press dl-hit ${className ?? ""}`}
      {...props}
    />
  );
}

function GoogleMark() {
  return (
    <svg
      className="dl-googleIcon"
      width="20"
      height="20"
      viewBox="0 0 48 48"
      aria-hidden="true"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  );
}

export function GoogleButton({
  busy,
  onClick,
}: {
  busy?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="dl-google"
      onClick={onClick}
      disabled={busy}
    >
      <span className="dl-googleState" />
      <span className="dl-googleInner">
        <GoogleMark />
        <span>{busy ? "로그인 중…" : "Google로 로그인"}</span>
      </span>
    </button>
  );
}

export function MicButton({
  pressed,
  disabled,
  unavailable,
  onClick,
}: {
  pressed: boolean;
  disabled?: boolean;
  unavailable?: boolean;
  onClick: () => void;
}) {
  const reduceMotion = useReducedMotion();
  const label = unavailable
    ? "말로 입력 시작. 이 기기에서는 말로 입력할 수 없어요. 키보드로 입력해 주세요."
    : pressed
      ? "받아쓰기 끝내기"
      : "말로 입력 시작";
  return (
    <button
      type="button"
      className="dl-composerIcon dl-dictationButton"
      aria-pressed={pressed}
      aria-label={label}
      disabled={disabled || unavailable}
      onClick={onClick}
    >
      <AnimatePresence initial={false}>
        <motion.span
          key={pressed ? "stop" : "mic"}
          initial={reduceMotion ? false : { opacity: 0, scale: 0.68 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: reduceMotion ? 0 : 0.18 }}
          aria-hidden="true"
        >
          {pressed ? (
            <Square size={21} fill="currentColor" strokeWidth={1.6} />
          ) : (
            <Mic size={28} strokeWidth={1.8} />
          )}
        </motion.span>
      </AnimatePresence>
    </button>
  );
}

export function Stars({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (score: number) => void;
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const status =
    value == null ? STAR_HELP : `${value}점 · ${STAR_LABEL[value]}`;

  return (
    <div className="dl-starBlock">
      <p id="survey-question" className="dl-surveyQuestion">
        {SURVEY_QUESTION}
      </p>
      <div
        role="radiogroup"
        aria-labelledby="survey-question"
        className="dl-stars"
      >
        {[1, 2, 3, 4, 5].map((score) => {
          const selected = value === score;
          const tab = value == null ? score === 1 : selected;
          return (
            <button
              key={score}
              ref={(node) => {
                refs.current[score - 1] = node;
              }}
              type="button"
              role="radio"
              className="dl-ratingStar"
              aria-checked={selected}
              aria-label={`5점 중 ${score}점, ${STAR_LABEL[score]}`}
              tabIndex={tab ? 0 : -1}
              onClick={() => onChange(score)}
              onKeyDown={(event) => {
                const forward =
                  event.key === "ArrowRight" || event.key === "ArrowDown";
                const back =
                  event.key === "ArrowLeft" || event.key === "ArrowUp";
                if (!forward && !back) return;
                event.preventDefault();
                const next = forward
                  ? Math.min(5, score + 1)
                  : Math.max(1, score - 1);
                onChange(next);
                refs.current[next - 1]?.focus();
              }}
            >
              <Star
                size={26}
                strokeWidth={1.75}
                fill={value != null && score <= value ? "currentColor" : "none"}
                aria-hidden="true"
              />
            </button>
          );
        })}
      </div>
      <div className="dl-starEnds">
        <span>{STAR_LABEL[1]}</span>
        <span>{STAR_LABEL[5]}</span>
      </div>
      <p
        id="star-status"
        className="dl-starStatus"
        data-kind={value == null ? "help" : "score"}
      >
        <span key={status}>{status}</span>
      </p>
    </div>
  );
}
