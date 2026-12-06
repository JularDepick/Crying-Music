"use client";

import { useEffect, useSyncExternalStore } from "react";
import { online } from "@/lib/online";
import type { Entry } from "@/lib/types";

/* 封面: 在线条目按封面名取缓存, 未命中或拉取失败时回退应用图标;
 * 只订阅在线曲库的通知, 播放进度变化不会让纯封面组件重渲染 */
export function useCover(entry: Entry | null): string {
  const name = entry?.coverName ?? "";
  useEffect(() => {
    if (name !== "") {
      void online.requestCover(name).catch(() => undefined);
    }
  }, [name]);
  const cached = useSyncExternalStore(
    online.subscribe,
    () => (name === "" ? "" : online.coverUrl(name)),
    () => ""
  );
  return cached !== "" ? cached : "/favicon.png";
}