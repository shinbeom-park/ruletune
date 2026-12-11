import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";

import {
  comparePrivacyContact,
  comparePrivacyEffectiveDate,
} from "@/lib/compare/privacy";

export const metadata = { title: "개인정보 처리방침 · RuleTune" };
const reviewContact = "ruletune.team@gmail.com";

export default function PrivacyPage() {
  return (
    <Suspense>
      <PrivacyNotice />
    </Suspense>
  );
}

async function PrivacyNotice() {
  await connection();
  const details = comparePrivacyContact();
  const effectiveDate = details && comparePrivacyEffectiveDate();
  const contact = details?.email ?? reviewContact;

  return (
    <main className="min-h-dvh bg-[#0a0a0a] px-5 py-10 text-[#fafafa]">
      <article className="mx-auto max-w-2xl space-y-8 leading-7">
        <Link
          href="/"
          className="inline-block text-lg font-semibold underline-offset-4 hover:underline"
        >
          RuleTune
        </Link>
        <header className="space-y-3">
          <h1 className="text-3xl font-semibold tracking-tight">
            개인정보 처리방침
          </h1>
          {effectiveDate ? (
            <p>시행일 {effectiveDate}</p>
          ) : details ? (
            <p>이 처리방침은 RuleTune 서비스 공개일부터 적용됩니다.</p>
          ) : (
            <p className="rounded-lg border border-white/15 px-4 py-3">
              개인정보 처리방침 검토용 초안입니다.
            </p>
          )}
        </header>

        <section className="space-y-2" aria-labelledby="privacy-collection">
          <h2 id="privacy-collection" className="text-lg font-semibold">
            처리하는 정보와 사용 목적
          </h2>
          <ul className="list-disc space-y-2 pl-5">
            <li>
              Google에서 받은 계정 식별자, 이메일, 프로필 이름과 사진 주소를
              로그인과 계정 관리에 사용합니다.
            </li>
            <li>
              맞춤 지침, 답변 방식 요청, 비교 질문을 지침 개선과 답변 생성에
              사용합니다. 감지된 개인정보는 마스킹되며, 감지 결과에 따라 입력이
              제한될 수 있습니다.
            </li>
            <li>
              비교와 복사 여부, 이용 횟수와 시각을 이용권 관리와 사용 현황
              집계에 사용합니다.
            </li>
            <li>
              설문에 참여하면 별점과 선택 입력한 자유 의견을 기능 개선과 설문
              보상에 사용합니다. 출시·업데이트 알림에 동의하면 로그인 이메일로
              안내를 보낼 수 있으며 동의 상태와 변경 시각을 기록합니다. 계정
              메뉴에서 수신 동의를 철회할 수 있습니다.
            </li>
          </ul>
        </section>

        <section className="space-y-2" aria-labelledby="privacy-providers">
          <h2 id="privacy-providers" className="text-lg font-semibold">
            서비스 제공에 사용하는 외부 서비스
          </h2>
          <p>
            Google은 계정 인증을 처리합니다. Supabase의 서울 데이터베이스에서
            계정과 서비스 이용 정보를 관리합니다. Vercel은 웹사이트와 서버
            요청을 처리하며, 운영 서버 함수는 미국 워싱턴 D.C. 지역에서
            실행됩니다.
          </p>
          <p>
            비교나 개선을 요청하면 필요한 맞춤 지침, 답변 방식, 질문이 HTTPS로
            OpenAI OpCo, LLC의 글로벌 API에 전송되어 개선 지침과 답변 생성에
            사용됩니다. RuleTune은 전송 전 감지된 개인정보를 가립니다. 데이터는
            미국 및{" "}
            <a
              href="https://openai.com/policies/sub-processor-list/"
              className="underline underline-offset-4"
            >
              OpenAI가 공개한 API 처리 국가
            </a>
            의 인프라에서 처리될 수 있습니다. OpenAI의 개인정보 연락처는{" "}
            <a
              href="mailto:privacy@openai.com"
              className="underline underline-offset-4"
            >
              privacy@openai.com
            </a>
            입니다.
          </p>
          <p>
            RuleTune은 입력과 출력을 OpenAI에 모델 개선이나 학습 목적으로
            공유하는 설정을 끈 상태로 운영합니다. OpenAI는 API 요청과 응답
            일부를 오남용 점검을 위해 기본 최대 30일 보관할 수 있으며, 법률이나
            안전상 필요에 따라 더 오래 보관할 수 있습니다.
          </p>
          <p>
            마이크를 켜면 브라우저의 음성 인식 기능이 받아쓰기를 처리합니다.
            음성 처리는 사용 중인 브라우저에 따라 외부에서 이루어질 수 있습니다.
            마이크를 끄고 직접 입력할 수도 있습니다.
          </p>
          <p>
            외부 처리에 대한 문의는 아래 이메일로 접수합니다. Google 로그인이나
            외부 API 처리를 원하지 않는 경우 로그인 또는 비교 요청을 진행하지
            않을 수 있습니다. 해당 기능은 이용할 수 없습니다.
          </p>
        </section>

        <section className="space-y-2" aria-labelledby="privacy-storage">
          <h2 id="privacy-storage" className="text-lg font-semibold">
            기록 보관과 삭제 요청
          </h2>
          <p>
            비교 대화는 감지된 개인정보가 가려진 상태로 같은 브라우저에 계정별
            최근 10건까지 저장됩니다. 브라우저에서 RuleTune 사이트 데이터를
            삭제하면 해당 기기의 대화와 로그인 세션을 지울 수 있습니다.
          </p>
          <p>
            서버의 계정, 비교 이용기록과 설문은 서비스 이용 기간 동안
            보유합니다. 계정 삭제 요청을 확인하거나 서비스가 종료되면 해당
            기록을 서버에서 삭제합니다. 관계 법령에 따라 보존해야 하는 기록이
            있다면 해당 기간 동안 분리 보관한 뒤 삭제합니다.
          </p>
          <p>
            아래 이메일로 열람, 정정, 삭제, 처리 정지나 동의 철회를 요청할 수
            있습니다. 요청 내용과 가입 이메일을 알려 주세요. 필요한 경우 본인
            또는 대리인 여부를 확인한 뒤 처리 결과를 이메일로 안내합니다.
          </p>
        </section>

        <section className="space-y-2" aria-labelledby="privacy-contact">
          <h2 id="privacy-contact" className="text-lg font-semibold">
            개인정보 문의
          </h2>
          <dl className="space-y-1">
            {details && (
              <div>
                <dt className="mr-2 inline font-medium">개인정보 보호책임자</dt>
                <dd className="inline">{details.operator}</dd>
              </div>
            )}
            <div>
              <dt className="mr-2 inline font-medium">문의 이메일</dt>
              <dd className="inline">
                <a
                  href={`mailto:${contact}`}
                  className="underline underline-offset-4"
                >
                  {contact}
                </a>
              </dd>
            </div>
          </dl>
        </section>
      </article>
    </main>
  );
}
