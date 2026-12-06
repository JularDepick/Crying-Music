"use client";

import type { CSSProperties } from "react";

/* 图标以遮罩方式着色, 颜色跟随 currentColor */
export function Icon({
  name,
  size = 20,
  color,
  className,
  style
}: {
  name: string;
  size?: number;
  color?: string;
  className?: string;
  style?: CSSProperties;
}) {
  const url = "url(/icons/" + name + ".svg)";
  return (
    <span
      aria-hidden="true"
      className={"icon" + (className ? " " + className : "")}
      style={{
        width: size,
        height: size,
        color: color ?? "inherit",
        WebkitMaskImage: url,
        maskImage: url,
        ...style
      }}
    />
  );
}