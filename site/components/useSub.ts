"use client";

import { useEffect } from "react";
import type { RefObject } from "react";

/* 区域外点击收起: 呼起按钮与面板各自参与命中判定, 命中任一即豁免 */
export function useSubPanel(
  open: boolean,
  close: () => void,
  refs: RefObject<HTMLElement | null>[]
): void {
  useEffect(() => {
    if (!open) {
      return;
    }
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      for (const ref of refs) {
        if (ref.current !== null && target !== null && ref.current.contains(target)) {
          return;
        }
      }
      close();
    };
    /* 页面失去焦点时统一收起子面板, 对应桌面端窗口失去激活的处理 */
    const onBlur = () => close();
    const timer = window.setTimeout(() => {
      document.addEventListener("pointerdown", onDown);
      window.addEventListener("cm:subs-hide", onBlur);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("cm:subs-hide", onBlur);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, ...refs]);
}