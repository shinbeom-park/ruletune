"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type VoiceTarget = "instruction" | "wish" | "question" | "refine";

type SpeechResult = {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
};

type SpeechRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: SpeechResult) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

const errors: Record<string, string> = {
  "not-allowed": "브라우저에서 마이크 권한을 허용해 주세요.",
  "service-not-allowed": "이 브라우저에서는 음성 인식을 사용할 수 없어요.",
  "audio-capture": "마이크가 연결되어 있는지 확인해 주세요.",
  network: "음성 인식에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.",
  "language-not-supported": "이 기기의 음성 인식은 한국어를 지원하지 않아요.",
};

export type VoiceState = {
  target: VoiceTarget;
  phase: "starting" | "listening" | "stopping" | "idle";
  notice: string;
};

type Dictation = {
  target: VoiceTarget;
  recognition: SpeechRecognition | null;
  timer?: number;
  stopping: boolean;
  text: string[];
  finish: (notice?: string) => void;
};

export function useDictation(
  onTranscript: (target: VoiceTarget, text: string) => void,
) {
  const active = useRef<Dictation | null>(null);
  const [voice, setVoice] = useState<VoiceState | null>(null);

  const release = useCallback(() => {
    const current = active.current;
    active.current = null;
    if (!current) return;
    window.clearTimeout(current.timer);
    current.recognition?.abort();
  }, []);

  useEffect(() => release, [release]);

  const cancel = useCallback(() => {
    release();
    setVoice(null);
  }, [release]);

  function toggle(target: VoiceTarget) {
    const existing = active.current;
    if (existing?.target === target) {
      if (existing.stopping) return;
      existing.stopping = true;
      if (!existing.recognition) {
        existing.finish();
        return;
      }
      setVoice({
        target,
        phase: "stopping",
        notice: "음성을 글로 바꾸고 있어요…",
      });
      // Some engines do not deliver end if Stop is clicked during startup.
      existing.timer = window.setTimeout(() => existing.finish(), 2_000);
      try {
        existing.recognition.stop();
      } catch {
        existing.finish();
      }
      return;
    }

    if (existing) cancel();
    const browser = window as Window & {
      SpeechRecognition?: new () => SpeechRecognition;
      webkitSpeechRecognition?: new () => SpeechRecognition;
    };
    const Recognition =
      browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    const update = (phase: VoiceState["phase"], notice: string) =>
      setVoice({ target, phase, notice });

    if (!Recognition || !window.isSecureContext) {
      update(
        "idle",
        "이 브라우저에서는 말로 입력할 수 없어요. 키보드로 입력해 주세요.",
      );
      return;
    }

    const current: Dictation = {
      target,
      recognition: null,
      stopping: false,
      text: [],
      finish(notice) {
        if (active.current !== current) return;
        release();
        const text = current.text.join(" ");
        if (text) onTranscript(target, text);
        update(
          "idle",
          notice ??
            (text
              ? "받아쓴 내용을 넣었어요. 보내기 전에 고칠 수 있어요."
              : "음성이 들리지 않았어요."),
        );
      },
    };
    active.current = current;

    function listen() {
      if (active.current !== current || current.stopping || !Recognition)
        return;
      const recognition = new Recognition();
      current.recognition = recognition;
      const ownsMic = () =>
        active.current === current && current.recognition === recognition;
      recognition.lang = "ko-KR";
      recognition.continuous = true;
      recognition.interimResults = false;
      recognition.onstart = () => {
        if (ownsMic() && !current.stopping) update("listening", "듣고 있어요");
      };
      recognition.onresult = ({ resultIndex, results }) => {
        if (!ownsMic()) return;
        for (let index = resultIndex; index < results.length; index++) {
          const result = results[index];
          const text = result[0].transcript.trim();
          if (result.isFinal && text) current.text.push(text);
        }
      };
      recognition.onerror = ({ error }) => {
        if (!ownsMic() || error === "no-speech") return;
        if (current.stopping && error === "aborted") current.finish();
        else
          current.finish(
            errors[error] ?? "음성을 인식하지 못했어요. 다시 시도해 주세요.",
          );
      };
      recognition.onend = () => {
        if (!ownsMic()) return;
        current.recognition = null;
        if (current.stopping) current.finish();
        else current.timer = window.setTimeout(listen, 200);
      };
      try {
        recognition.start();
      } catch {
        current.finish(
          "마이크를 열지 못했어요. 권한을 확인하고 다시 시도해 주세요.",
        );
      }
    }

    update("starting", "마이크를 켜고 있어요…");
    listen();
  }

  return { voice, toggle, cancel };
}
