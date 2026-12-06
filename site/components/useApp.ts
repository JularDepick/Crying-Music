"use client";

import { useSyncExternalStore } from "react";
import { appStoreInstance } from "@/lib/store";

/* 组件读取状态与动作的唯一入口 */
export function useApp() {
  const state = useSyncExternalStore(
    appStoreInstance.subscribe,
    appStoreInstance.getSnapshot,
    appStoreInstance.getSnapshot
  );
  return { state, store: appStoreInstance };
}