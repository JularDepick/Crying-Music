"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useApp } from "./useApp";
import { useCover } from "./useCover";
import { useSubPanel } from "./useSub";
import { Icon } from "./Icon";
import { IconButton, Slider } from "./ui";
import styles from "./player.module.css";
import { int2mmss } from "@/lib/format";
import { audioPositionMs } from "@/lib/audio";
import type { PlayMode } from "@/lib/types";

const MODES: { mode: PlayMode; label: string; icon: string }[] = [
  { mode: 0, label: "随机播放", icon: "playerbar/randomsort" },
  { mode: 1, label: "顺序播放", icon: "playerbar/listsort" },
  { mode: 2, label: "单曲循环", icon: "playerbar/cycleone" },
  { mode: 3, label: "列表循环", icon: "playerbar/cyclelist" }
];

const MODE_ICONS = ["playerbar/randomsort", "playerbar/listsort", "playerbar/cycleone", "playerbar/cyclelist"];

export default function PlayerBar({
  variant,
  onOpenLyrics,
  listVisible,
  onToggleList,
  forceHidden,
  onInteractionChange
}: {
  variant: "main" | "lyrics";
  onOpenLyrics: () => void;
  listVisible: boolean;
  onToggleList: () => void;
  /* 歌词页播放条淡出时一并收起弹层, 不留可见状态 */
  forceHidden?: boolean;
  onInteractionChange?: (locked: boolean) => void;
}) {
  const { state, store } = useApp();
  const entry = store.currentEntry();
  const coverSrc = useCover(entry);
  const [modeOpen, setModeOpen] = useState(false);
  const [volumeOpen, setVolumeOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [dragValue, setDragValue] = useState<number | null>(null);
  const [overflow, setOverflow] = useState(0);
  const [, setTick] = useState(0);
  const titleWrapRef = useRef<HTMLDivElement | null>(null);
  const titleRef = useRef<HTMLSpanElement | null>(null);
  const modeBtnRef = useRef<HTMLDivElement | null>(null);
  const modePanelRef = useRef<HTMLDivElement | null>(null);
  const volBtnRef = useRef<HTMLDivElement | null>(null);
  const volPanelRef = useRef<HTMLDivElement | null>(null);
  const moreBtnRef = useRef<HTMLDivElement | null>(null);
  const morePanelRef = useRef<HTMLDivElement | null>(null);

  useSubPanel(modeOpen, () => setModeOpen(false), [modeBtnRef, modePanelRef]);
  useSubPanel(volumeOpen, () => setVolumeOpen(false), [volBtnRef, volPanelRef]);
  useSubPanel(moreOpen, () => setMoreOpen(false), [moreBtnRef, morePanelRef]);

  useEffect(() => {
    if (forceHidden) {
      setModeOpen(false);
      setVolumeOpen(false);
      setMoreOpen(false);
      setDragValue(null);
    }
  }, [forceHidden]);

  useEffect(() => {
    onInteractionChange?.(modeOpen || volumeOpen || moreOpen);
  }, [modeOpen, volumeOpen, moreOpen, onInteractionChange]);

  const song = entry?.songname ?? "曲名";
  const singer = entry?.singer ?? "歌手";
  const title = entry === null ? "曲名 - 歌手" : song + " - " + singer;

  useEffect(() => {
    const wrap = titleWrapRef.current;
    const inner = titleRef.current;
    if (wrap === null || inner === null) {
      setOverflow(0);
      return;
    }
    setOverflow(Math.max(0, inner.scrollWidth - wrap.clientWidth));
  }, [title]);

  /* 播放中自行按 250 毫秒推进进度条, 不依赖状态枢纽的粗粒度位置 */
  useEffect(() => {
    if (!state.playing) {
      return;
    }
    const timer = window.setInterval(() => setTick((n) => n + 1), 250);
    return () => window.clearInterval(timer);
  }, [state.playing]);

  const playing = state.playing;
  const durationSec = Math.max(0, Math.floor(state.durationMs / 1000));
  const liveMs = state.playing ? audioPositionMs() : state.positionMs;
  const shownSec = dragValue !== null ? dragValue : Math.floor(liveMs / 1000);
  const modeIcon = MODE_ICONS[state.playMode] ?? MODE_ICONS[1];
  const gapA = state.ui.sidebarSpread ? 30 : 40;

  return (
    <div className={styles.bar} data-variant={variant} data-playerbar>
      <div className={styles.left}>
        <div className={styles.coverWrap}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className={styles.coverImg} src={coverSrc} alt="封面" />
          <button
            type="button"
            className={styles.coverOverlay}
            title={variant === "lyrics" ? "退出歌词页" : "打开歌词页"}
            onClick={onOpenLyrics}
          >
            <Icon name={variant === "lyrics" ? "playerbar/lyricsclose" : "playerbar/lyricsopen"} size={26} color="#fff" />
          </button>
        </div>
        <div className={styles.info}>
          <div className={styles.titleRow}>
            <div className={styles.titleViewport} ref={titleWrapRef} title={overflow > 0 ? title : undefined}>
              <span
                ref={titleRef}
                className={styles.titleInner + (overflow > 0 ? " " + styles.titleScrolling : "")}
                style={
                  overflow > 0
                    ? ({
                        "--marquee-shift": -overflow + "px",
                        "--marquee-duration": Math.max(3600, overflow * 30 * 4) + "ms"
                      } as CSSProperties)
                    : undefined
                }
              >
                {title}
              </span>
            </div>
          </div>
          <div className={styles.actions}>
            <IconButton
              name={entry !== null && state.liked.includes(entry.key) ? "function/liked" : "function/like"}
              size={20}
              disabled={entry === null}
              color={
                entry === null
                  ? "var(--forbd-dark-color)"
                  : state.liked.includes(entry.key)
                    ? "var(--btn-icon-red)"
                    : "var(--btn-icon-color)"
              }
              title="喜欢"
              onClick={() => {
                if (entry !== null) {
                  store.toggleLiked(entry.key);
                }
              }}
            />
            <div className={styles.popWrap} ref={moreBtnRef}>
              <IconButton name="function/more" size={20} title="更多" onClick={() => setMoreOpen(!moreOpen)} />
              {moreOpen ? (
                <div className={styles.morePanel} ref={morePanelRef}>
                  <button
                    type="button"
                    className={styles.moreItem}
                    onClick={() => {
                      setMoreOpen(false);
                      onOpenLyrics();
                    }}
                  >
                    歌词页
                  </button>
                  <button
                    type="button"
                    className={styles.moreItem}
                    onClick={() => {
                      setMoreOpen(false);
                      store.clearQueue();
                    }}
                  >
                    清空列表
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      <div className={styles.center}>
        <div className={styles.rowA} style={{ gap: gapA }}>
          <div className={styles.popWrap} ref={modeBtnRef}>
            <IconButton name={modeIcon} size={20} title="播放顺序" onClick={() => setModeOpen(!modeOpen)} />
            {modeOpen ? (
              <div className={styles.modePanel} ref={modePanelRef}>
                {MODES.map((one) => (
                  <button
                    key={one.mode}
                    type="button"
                    className={styles.modeItem}
                    onClick={() => {
                      store.setPlayMode(one.mode);
                      setModeOpen(false);
                    }}
                  >
                    <Icon name={one.icon} size={20} />
                    {one.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <IconButton name="playerbar/lastone" size={20} title="上一曲" onClick={() => store.playPrev()} />
          <button
            type="button"
            className={styles.playBtn}
            title={playing ? "暂停" : "播放"}
            onClick={() => store.togglePlay()}
          >
            <Icon name={playing ? "playerbar/pause" : "playerbar/play"} size={20} />
          </button>
          <IconButton name="playerbar/nextone" size={20} title="下一曲" onClick={() => store.playNext(false)} />
          <div className={styles.popWrap} ref={volBtnRef}>
            <IconButton
              name={state.volume === 0 ? "playerbar/soundless" : "playerbar/sound"}
              size={20}
              title="音量"
              onClick={() => setVolumeOpen(!volumeOpen)}
            />
            {volumeOpen ? (
              <div className={styles.volumePanel} ref={volPanelRef}>
                <span>{state.volume}%</span>
                <Slider
                  value={state.volume}
                  max={100}
                  vertical
                  ariaLabel="音量"
                  onInput={(v) => store.setVolume(v)}
                />
                <IconButton
                  name={state.volume === 0 ? "playerbar/soundless.sub" : "playerbar/sound.sub"}
                  size={20}
                  title="静音"
                  onClick={() => store.toggleMute()}
                />
              </div>
            ) : null}
          </div>
        </div>

        <div className={styles.rowB}>
          <span>{int2mmss(shownSec)}</span>
          <div className={styles.progressSlider}>
            <Slider
              value={shownSec}
              max={durationSec}
              ariaLabel="播放进度"
              onInput={(v) => setDragValue(v)}
              onCommit={(v) => {
                setDragValue(null);
                store.seek(v * 1000);
                if (!state.playing) {
                  store.togglePlay();
                }
              }}
            />
          </div>
          <span>{int2mmss(durationSec)}</span>
        </div>
      </div>

      <div className={styles.right}>
        <IconButton
          name="playerbar/playerlist"
          size={20}
          title="播放列表"
          color={listVisible ? "var(--btn-hover-color)" : undefined}
          onClick={onToggleList}
        />
      </div>
    </div>
  );
}