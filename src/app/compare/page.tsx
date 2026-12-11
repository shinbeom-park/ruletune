import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { LiveComparison } from "@/components/compare/app";
import { compareLiveEnabled, comparePrivacyUrl } from "@/server/compare/live";

export const metadata = { title: "맞춤 지침 비교 · RuleTune" };

export default function ComparePage() {
  return (
    <Suspense>
      <EnabledComparePage />
    </Suspense>
  );
}

async function EnabledComparePage() {
  await connection();
  if (!compareLiveEnabled()) notFound();
  return <LiveComparison privacyUrl={comparePrivacyUrl()} />;
}
