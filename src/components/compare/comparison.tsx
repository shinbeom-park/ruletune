import { AnswerBody, CopyAnswerButton } from "@/components/compare/answer-body";
import { ThreadMessage } from "@/components/compare/chat";
import type { CompareVerdict } from "@/lib/compare/contract";
import { toPlainText } from "@/lib/compare/markdown";

type Answers = { existing: string; improved: string };

/** 개선 지침이 원문에서 줄인 것. 모두 화면에서 직접 센 숫자다. */
type InstructionGain = {
  before: number;
  after: number;
  removed: number;
  merged: number;
  refined: number;
};

const count = (value: number) => value.toLocaleString("ko-KR");

/** 답변이 비슷할 때도 지침에서 실제로 얻은 것을 숫자로 알려 준다. */
function gainLines(gain: InstructionGain | undefined) {
  if (!gain) return [];
  const saved = gain.before - gain.after;
  return [
    saved >= 20 &&
      `지침 길이가 ${count(gain.before)}자에서 ${count(gain.after)}자로 줄었어요.`,
    gain.removed > 0 &&
      `지금 모델에는 필요 없는 문장 ${count(gain.removed)}개를 덜어 냈어요.`,
    gain.merged > 0 && `겹치는 문장 ${count(gain.merged)}개를 하나로 합쳤어요.`,
    gain.refined > 0 &&
      `모호하거나 과하게 강조한 문장 ${count(gain.refined)}개를 다듬었어요.`,
  ].filter((line): line is string => Boolean(line));
}

export function Comparison({
  id,
  serviceLabel,
  answers,
  notes,
  verdict,
  watch,
  gain,
}: {
  id: string;
  serviceLabel: string;
  answers: Answers;
  notes?: string[];
  /** 이전 기록에는 없다. 없으면 차이가 있는 것으로 보고 notes만 보여 준다. */
  verdict?: CompareVerdict;
  watch?: string;
  gain?: InstructionGain;
}) {
  const similar = verdict === "similar";
  const gains = similar ? gainLines(gain) : [];
  const lengths = {
    existing: toPlainText(answers.existing).length,
    improved: toPlainText(answers.improved).length,
  };
  return (
    <ThreadMessage className="dl-chatRound">
      <h2 id={`compare-${id}`} tabIndex={-1} className="dl-h2 dl-compareTitle">
        {similar
          ? "이 질문에서는 두 답변이 거의 같아요"
          : "같은 질문, 두 지침의 답변"}
      </h2>
      <p className="dl-meta dl-previewNote">
        RuleTune의 AI가 각 지침을 적용해 만든 미리보기예요. 실제 {serviceLabel}{" "}
        답변과 다를 수 있어요.
      </p>
      {(similar || (notes && notes.length > 0) || watch) && (
        <section
          className="dl-diffNotes"
          data-verdict={verdict}
          aria-labelledby={`notes-${id}`}
        >
          <h3 id={`notes-${id}`}>
            {similar ? "왜 비슷하게 나왔나요?" : "무엇이 달라졌나요?"}
          </h3>
          {watch && !similar && (
            <p className="dl-diffWatch">
              <span>볼 점</span> {watch}
            </p>
          )}
          {notes && notes.length > 0 && (
            <ul>
              {notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          )}
          {similar && (
            <>
              <p>
                기존 지침에 답변을 바꿀 만한 문제가 적었다는 뜻이에요. 그래도
                개선 지침은 아래만큼 가벼워졌어요.
              </p>
              {gains.length > 0 ? (
                <ul className="dl-gainList">
                  {gains.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              ) : (
                <p>
                  지침에서 바뀐 부분도 거의 없어요. 지금 지침을 그대로 써도
                  괜찮아요.
                </p>
              )}
            </>
          )}
        </section>
      )}
      <div
        className="dl-split dl-responseGrid dl-responseStack"
        aria-label="지침별 답변 비교"
        role="group"
      >
        <section className="dl-card dl-answerCard">
          <h3 className="dl-h2">
            <span className="dl-responseOrder" aria-hidden="true">
              1
            </span>{" "}
            기존 지침 답변
            <span className="dl-answerLength">{count(lengths.existing)}자</span>
          </h3>
          <CopyAnswerButton source={answers.existing} label="기존 지침 답변" />
          <AnswerBody source={answers.existing} />
        </section>
        <section className="dl-card dl-answerCard">
          <h3
            id={`improved-${id}`}
            tabIndex={-1}
            className="dl-h2 dl-improvedTitle"
          >
            <span className="dl-responseOrder" aria-hidden="true">
              2
            </span>{" "}
            개선 지침 답변
            <span className="dl-answerLength">{count(lengths.improved)}자</span>
          </h3>
          <CopyAnswerButton source={answers.improved} label="개선 지침 답변" />
          <p className="dl-meta dl-backLink">
            <a href={`#compare-${id}`}>위에서 기존 지침 답변도 볼 수 있어요</a>
          </p>
          <AnswerBody source={answers.improved} />
        </section>
      </div>
    </ThreadMessage>
  );
}
