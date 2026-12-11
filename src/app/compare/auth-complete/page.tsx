"use client";

import { useEffect } from "react";

export default function AuthComplete() {
  useEffect(() => {
    const channel = new BroadcastChannel("ruletune-compare-auth");
    channel.postMessage("complete");
    channel.close();
    window.close();
  }, []);
  return <p>RuleTune을 열어 둔 탭으로 돌아가 이어서 진행해 주세요.</p>;
}
