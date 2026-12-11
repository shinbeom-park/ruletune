import { connection } from "next/server";
import { Suspense } from "react";

import { AdminDashboard } from "@/components/admin-dashboard";
import { authorizeAdmin } from "@/server/admin";

import "@/components/compare/compare.css";
import "@/components/admin/admin.css";

export const metadata = { title: "운영 대시보드 · RuleTune" };

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="dl-root ad-root" data-theme="dark">
      <main className="ad-main">{children}</main>
    </div>
  );
}

async function AdminGate() {
  await connection();
  const access = await authorizeAdmin(crypto.randomUUID());
  if (!access.ok) {
    return (
      <Shell>
        <h1 className="ad-title">운영 대시보드</h1>
        <p className="ad-lead">
          {access.reason === "unauthenticated"
            ? "관리자 계정으로 로그인해야 볼 수 있어요."
            : "이 계정은 관리자 목록에 없어서 볼 수 없어요."}
        </p>
        <p className="ad-lead">
          <a className="ad-link" href="/compare">
            비교 화면에서 Google로 로그인하기
          </a>{" "}
          뒤 이 주소를 다시 열어 주세요.
        </p>
      </Shell>
    );
  }
  return <AdminDashboard />;
}

export default function AdminPage() {
  return (
    <Suspense
      fallback={
        <Shell>
          <p className="ad-lead">불러오는 중이에요.</p>
        </Shell>
      }
    >
      <AdminGate />
    </Suspense>
  );
}
