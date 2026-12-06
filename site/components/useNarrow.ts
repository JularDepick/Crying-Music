"use client";

import { useEffect, useState } from "react";

/* 窄视口: 左侧栏强制折叠, 布局按可用的最小宽度退化 */
export function useNarrow(maxWidth = 1000): boolean {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(max-width: " + maxWidth + "px)");
    const update = () => setNarrow(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, [maxWidth]);
  return narrow;
}