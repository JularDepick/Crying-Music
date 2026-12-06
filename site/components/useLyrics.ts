"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "./useApp";
import { parseLyrics, lineIndexAt, wordProgressAt } from "@/lib/lyrics";
import { online } from "@/lib/online";
import { audioPositionMs } from "@/lib/audio";
import type { Entry } from "@/lib/types";
import type { LyricLine as Line } from "@/lib/lyrics";

export interface LyricState {
  lines: Line[];
  index: number;
  word: number;
  progress: number;
  placeholder: boolean;
  offsetMs: number;
  name: string;
}

/* 歌词状态: 文本按当前条目加载, 播放位置以 30fps 推进, 供歌词页取用 */
export function useLyrics(entry: Entry | null): LyricState {
  const { state } = useApp();
  const [text, setText] = useState("");
  const [placeholder, setPlaceholder] = useState(false);
  const [tick, setTick] = useState(0);
  const tickRef = useRef(0);
  const name = entry?.lyricsName ?? "";
  const variant = name === "" ? "" : name + (state.ui.lyricsEnhanced ? "#elrc" : "#lrc");
  const offsetMs = variant === "" ? 0 : online.lyricsOffsetMs(variant);

  useEffect(() => {
    let alive = true;
    setText("");
    setPlaceholder(false);
    if (entry === null) {
      return;
    }
    void (async () => {
      try {
        if (entry.lyricsName === "") {
          return;
        }
        const text = await online.requestLyrics(entry.lyricsName, state.ui.lyricsEnhanced);
        if (alive) {
          setText(text);
          setPlaceholder(false);
        }
      } catch {
        if (alive) {
          setText("");
          setPlaceholder(false);
        }
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry?.key, entry?.lyricsName, state.ui.lyricsEnhanced]);

  useEffect(() => {
    if (!state.playing) {
      return;
    }
    const timer = window.setInterval(() => {
      tickRef.current += 1;
      setTick(tickRef.current);
    }, 33);
    return () => window.clearInterval(timer);
  }, [state.playing]);

  const lines = useMemo(() => parseLyrics(text, state.ui.lyricsEnhanced), [text, state.ui.lyricsEnhanced]);

  /* 播放中直接读音频当前位置, 逐字进度才有秒级以下的精度 */
  const baseMs = state.playing ? audioPositionMs() : state.positionMs;
  const sec = (baseMs + offsetMs) / 1000;
  const rawIndex = lines.length === 0 ? -1 : lineIndexAt(lines, sec);
  const index = lines.length === 0 ? -1 : rawIndex < 0 ? 0 : rawIndex;
  const prog = index >= 0 ? wordProgressAt(lines, index, sec, 3000) : { index: -1, progress: 0 };
  void tick;

  return {
    lines,
    index,
    word: prog.index,
    progress: prog.progress,
    placeholder,
    offsetMs,
    name: variant
  };
}