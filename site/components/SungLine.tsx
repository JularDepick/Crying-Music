"use client";

import type { LyricLine } from "@/lib/lyrics";
import type { CSSProperties } from "react";

/* 歌词行: 非当前行纯文本, 当前行按词级时间戳着色, 边界停在词内由渐变实现 */
export default function SungLine({
  line,
  isCurrent,
  word,
  progress,
  fontSize,
  fontFamily,
  baseColor,
  sungColor,
  percentOnly
}: {
  line: LyricLine;
  isCurrent: boolean;
  word: number;
  progress: number;
  fontSize: number;
  fontFamily: string;
  baseColor: string;
  sungColor: string;
  /* 单行进度: 只渲染当前这一行, 进度取整行比例由调用方给出 */
  percentOnly?: number;
}) {
  const style: CSSProperties = {
    fontSize,
    fontFamily,
    lineHeight: 1.5,
    textAlign: "center",
    whiteSpace: "pre-wrap",
    wordBreak: "break-word",
    color: baseColor
  };

  if (!isCurrent) {
    return <div style={style}>{line.text}</div>;
  }

  if (line.words.length === 0) {
    return <div style={style}>{line.text}</div>;
  }

  return (
    <div style={style}>
      {line.head !== "" ? <span>{line.head}</span> : null}
      {line.words.map((one, index) => {
        if (index < word) {
          return (
            <span key={index} style={{ color: sungColor }}>
              {one.text}
            </span>
          );
        }
        if (index === word) {
          const p = percentOnly !== undefined ? percentOnly : progress;
          return (
            <span
              key={index}
              style={{
                backgroundImage:
                  "linear-gradient(90deg, " + sungColor + " " + (p * 100).toFixed(2) + "%, " + baseColor + " " + (p * 100).toFixed(2) + "%)",
                WebkitBackgroundClip: "text",
                backgroundClip: "text",
                color: "transparent"
              }}
            >
              {one.text}
            </span>
          );
        }
        return (
          <span key={index} style={{ color: baseColor }}>
            {one.text}
          </span>
        );
      })}
    </div>
  );
}