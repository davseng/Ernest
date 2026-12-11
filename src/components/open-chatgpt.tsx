"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

function isAppleMobile() {
  // iPadOS can request desktop sites and identify itself as a Mac.
  return /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function OpenChatGPT() {
  const useApp = useSyncExternalStore(subscribe, isAppleMobile, () => false);
  const web = <a href="https://chatgpt.com/" target="_blank" rel="noreferrer">
    {useApp ? "Use website" : "Open ChatGPT ›"}
  </a>;

  if (!useApp) return web;

  // Keep the fallback explicit so returning to Ernest never launches a second tab.
  return <div className="chatgpt-options">
    <a href="chatgpt://">Open ChatGPT app ›</a>
    {web}
  </div>;
}
