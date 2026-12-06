"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "./useApp";
import { useCover } from "./useCover";
import { useLyrics } from "./useLyrics";
import SungLine from "./SungLine";
import PlayerBar from "./PlayerBar";
import PlaylistPanel from "./PlaylistPanel";
import { Icon } from "./Icon";
import { design } from "@/lib/design";
import { online } from "@/lib/online";
import { mmss } from "@/lib/format";
import styles from "./lyrics.module.css";

/* 播放条在歌词页每秒会被父组件重渲染, 用 memo 把它的重绘限制在自身状态变化 */
const MemoPlayerBar = memo(PlayerBar);

/* 全屏歌词页: 封面, 可锚定的歌词列, 逐字进度, 右键调节菜单, 淡出的播放条与播放列表面板 */
export default function LyricsPage({ onClose }: { onClose: () => void }) {
  const { state, store } = useApp();
  const entry = store.currentEntry();
  const cover = useCover(entry);
  const lyrics = useLyrics(entry);
  const pageRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<HTMLDivElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const lineRefs = useRef(new Map<number, HTMLDivElement>());
  const programmaticScroll = useRef(false);
  const hideTimer = useRef<number | null>(null);
  const reanchorTimer = useRef<number | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [userScrolled, setUserScrolled] = useState(false);
  const [seekVisible, setSeekVisible] = useState(false);
  const [barVisible, setBarVisible] = useState(true);
  const [locked, setLocked] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);

  const anchor = state.ui.lyricsAnchor;
  const variant = lyrics.name;

  useEffect(() => {
    const el = pageRef.current;
    if (el === null) {
      return;
    }
    const update = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const anchorToCurrent = useCallback(() => {
    const view = viewRef.current;
    const line = lineRefs.current.get(lyrics.index);
    if (view === null || line === undefined) {
      return;
    }
    programmaticScroll.current = true;
    view.scrollTop = Math.max(0, line.offsetTop - view.clientHeight * anchor);
  }, [lyrics.index, anchor]);

  useEffect(() => {
    if (!userScrolled) {
      anchorToCurrent();
    }
  }, [lyrics.index, lyrics.lines.length, size.h, anchor, userScrolled, anchorToCurrent]);

  const updateSeek = useCallback(() => {
    const view = viewRef.current;
    const line = lineRefs.current.get(lyrics.index);
    if (view === null || line === undefined) {
      setSeekVisible(false);
      return;
    }
    const bandTop = view.scrollTop + view.clientHeight * anchor;
    const tol = Math.max(1, line.offsetHeight * 0.1);
    setSeekVisible(Math.abs(line.offsetTop - bandTop) > tol);
  }, [lyrics.index, anchor]);

  useEffect(() => {
    updateSeek();
  }, [updateSeek, size.h]);

  const scheduleReanchor = () => {
    if (reanchorTimer.current !== null) {
      window.clearTimeout(reanchorTimer.current);
    }
    reanchorTimer.current = window.setTimeout(() => {
      reanchorTimer.current = null;
      setUserScrolled(false);
      anchorToCurrent();
      updateSeek();
    }, 3000);
  };

  const showBar = useCallback(() => {
    setBarVisible(true);
    if (hideTimer.current !== null) {
      window.clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  }, []);

  const scheduleHide = useCallback(() => {
    if (locked || panelOpen) {
      return;
    }
    if (hideTimer.current !== null) {
      window.clearTimeout(hideTimer.current);
    }
    hideTimer.current = window.setTimeout(() => {
      hideTimer.current = null;
      setBarVisible(false);
      setPanelOpen(false);
    }, design.playerBarHideDelayMs);
  }, [locked, panelOpen]);

  useEffect(() => {
    if (locked || panelOpen) {
      showBar();
    } else {
      scheduleHide();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locked, panelOpen]);

  useEffect(() => {
    return () => {
      if (hideTimer.current !== null) {
        window.clearTimeout(hideTimer.current);
      }
      if (reanchorTimer.current !== null) {
        window.clearTimeout(reanchorTimer.current);
      }
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") {
        return;
      }
      if (menu !== null) {
        setMenu(null);
        return;
      }
      if (panelOpen) {
        setPanelOpen(false);
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menu, panelOpen, onClose]);

  useEffect(() => {
    if (menu === null && !panelOpen) {
      return;
    }
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (menu !== null && menuRef.current !== null && target !== null && menuRef.current.contains(target)) {
        return;
      }
      if (panelOpen) {
        if (panelRef.current !== null && target !== null && panelRef.current.contains(target)) {
          return;
        }
        if (barRef.current !== null && target !== null && barRef.current.contains(target)) {
          return;
        }
      }
      if (menu !== null) {
        setMenu(null);
      }
      if (panelOpen) {
        setPanelOpen(false);
      }
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [menu, panelOpen]);

  const coverSide = Math.min(size.w * 0.32, size.h * 0.6);
  const baseColor = state.ui.lyricsColor === "" ? "var(--btn-icon-color)" : state.ui.lyricsColor;
  const fontSize = state.ui.lyricsFontSize;

  const openLyrics = useCallback(() => onClose(), [onClose]);
  const toggleList = useCallback(() => setPanelOpen((prev) => !prev), []);
  const onInteraction = useCallback((next: boolean) => {
    setLocked((prev) => (prev === next ? prev : next));
  }, []);

  const seekToLine = () => {
    const line = lyrics.lines[lyrics.index];
    if (line === undefined) {
      return;
    }
    setUserScrolled(false);
    anchorToCurrent();
    if (line.t >= 0) {
      store.seek(line.t * 1000);
    }
  };

  const setOffset = (delta: number) => {
    if (variant === "") {
      return;
    }
    online.setLyricsOffsetMs(variant, online.lyricsOffsetMs(variant) + delta);
  };

  return (
    <div
      ref={pageRef}
      className={styles.page}
      onPointerMove={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const y = event.clientY - rect.top;
        const inHot =
          x >= 2 - design.playerBarHotPad &&
          x <= rect.width - 2 + design.playerBarHotPad &&
          y >= rect.height - 98 - design.playerBarHotPad &&
          y <= rect.height - 2 + design.playerBarHotPad;
        if (inHot) {
          showBar();
        } else {
          scheduleHide();
        }
      }}
    >
      <button type="button" className={styles.close} title="退出歌词页" onClick={onClose}>
        <Icon name="function/closedown" size={20} />
      </button>

      <div
        className={styles.cover}
        style={{ left: size.w * 0.171, top: size.h * 0.261, width: coverSide, height: coverSide }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={cover} alt="封面" className={styles.coverImg} />
      </div>

      <div
        className={styles.head}
        style={{
          left: size.w * 0.576,
          width: size.w * 0.248,
          top: Math.max(0, size.h * 0.261 - 14 - fontSize * 2.6)
        }}
      >
        <div className={styles.songTitle} style={{ fontSize, fontFamily: "var(--lyrics-font)" }} title={entry?.songname ?? ""}>
          {entry?.songname ?? ""}
        </div>
        <div
          className={styles.songSinger}
          style={{ fontSize: Math.round(fontSize * design.lyricsSingerFontScale), fontFamily: "var(--lyrics-font)" }}
        >
          {entry?.singer ?? ""}
        </div>
      </div>

      <div
        ref={viewRef}
        className={styles.lyrics}
        style={{
          left: size.w * 0.576,
          width: size.w * 0.248,
          top: size.h * 0.261,
          height: coverSide,
          paddingTop: coverSide * anchor,
          paddingBottom: coverSide * (1 - anchor)
        }}
        onScroll={() => {
          if (programmaticScroll.current) {
            programmaticScroll.current = false;
            updateSeek();
            return;
          }
          setUserScrolled(true);
          updateSeek();
          scheduleReanchor();
        }}
        onContextMenu={(event) => {
          event.preventDefault();
          const rect = pageRef.current?.getBoundingClientRect();
          if (rect === undefined) {
            return;
          }
          setMenu({
            x: Math.min(event.clientX - rect.left, Math.max(8, rect.width - 308)),
            y: Math.min(event.clientY - rect.top, Math.max(8, rect.height - 300))
          });
        }}
      >
        {lyrics.lines.length === 0 ? (
          <div className={styles.noLyrics} style={{ fontSize, fontFamily: "var(--lyrics-font)" }}>
            {lyrics.placeholder ? "暂无歌词" : ""}
          </div>
        ) : (
          lyrics.lines.map((line, index) => {
            const current = index === lyrics.index;
            return (
              <div
                key={index + ":" + line.t}
                ref={(el) => {
                  if (el === null) {
                    lineRefs.current.delete(index);
                  } else {
                    lineRefs.current.set(index, el);
                  }
                }}
                className={styles.line}
              >
                <SungLine
                  line={line}
                  isCurrent={current}
                  word={current ? lyrics.word : -1}
                  progress={current ? lyrics.progress : 0}
                  fontSize={fontSize}
                  fontFamily="var(--lyrics-font)"
                  baseColor={current ? baseColor : "var(--forbd-dark-color)"}
                  sungColor="var(--chose-cyan-color)"
                />
              </div>
            );
          })
        )}
      </div>

      {seekVisible ? (
        <button
          type="button"
          className={styles.seekAnchor}
          style={{ left: size.w * 0.576 - 76, top: size.h * 0.261 + coverSide * anchor - 16 }}
          title="回到当前行"
          onClick={seekToLine}
        >
          <span className={styles.seekCircle}>
            <Icon name="function/jump2playing" size={14} color="var(--main-area-color)" />
          </span>
          <span className={styles.seekTime}>{mmss(lyrics.lines[lyrics.index]?.t ?? 0)}</span>
        </button>
      ) : null}

      {menu !== null ? (
        <div ref={menuRef} className={styles.menu} style={{ left: menu.x, top: menu.y }}>
          <div className={styles.menuRow}>
            <span className={styles.menuLabel}>歌词字号</span>
            <button type="button" className={styles.stepBtn} onClick={() => store.setLyricsFontSize(fontSize - design.lyricsFontSizeStep)}>
              -
            </button>
            <span className={styles.menuValue}>{fontSize} px</span>
            <button type="button" className={styles.stepBtn} onClick={() => store.setLyricsFontSize(fontSize + design.lyricsFontSizeStep)}>
              +
            </button>
          </div>
          <div className={styles.menuRow}>
            <span className={styles.menuLabel}>歌词颜色</span>
            <div className={styles.swatchRow}>
              {design.lyricsColorOptions.map((one) => (
                <button
                  key={one.id === "" ? "theme" : one.id}
                  type="button"
                  title={one.label}
                  className={
                    styles.swatch +
                    (state.ui.lyricsColor === one.id ? " " + styles.swatchOn : "") +
                    (one.id === "" ? " " + styles.swatchTheme : "")
                  }
                  style={one.id === "" ? undefined : { background: one.id }}
                  onClick={() => store.setLyricsColor(one.id)}
                />
              ))}
            </div>
          </div>
          <div className={styles.menuRow}>
            <span className={styles.menuLabel}>显示位置</span>
            <div className={styles.optionRow}>
              {design.lyricsAnchorOptions.map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  className={
                    styles.optionBtn + (Math.abs(state.ui.lyricsAnchor - ratio) < 0.001 ? " " + styles.optionOn : "")
                  }
                  onClick={() => store.setLyricsAnchor(ratio)}
                >
                  {Math.round(ratio * 100)}%
                </button>
              ))}
            </div>
          </div>
          <div className={styles.menuRow}>
            <span className={styles.menuLabel}>歌词偏移</span>
            <button type="button" className={styles.stepBtn} onClick={() => setOffset(-design.lyricsOffsetStepMs)}>
              -
            </button>
            <span className={styles.menuValue}>
              {lyrics.offsetMs > 0 ? "+" : ""}
              {lyrics.offsetMs} ms
            </span>
            <button type="button" className={styles.stepBtn} onClick={() => setOffset(design.lyricsOffsetStepMs)}>
              +
            </button>
            <button
              type="button"
              className={styles.resetBtn}
              onClick={() => {
                if (variant !== "") {
                  online.setLyricsOffsetMs(variant, 0);
                }
              }}
            >
              偏移复位
            </button>
          </div>
          <div className={styles.menuFoot}>
            {state.ui.lyricsEnhanced ? "增强歌词(elrc)" : "普通歌词(lrc)"}
            {lyrics.placeholder ? " · 该曲暂无歌词" : ""}
          </div>
          <div className={styles.menuHint}>点击菜单外或按 Esc 收起</div>
        </div>
      ) : null}

      <div
        className={styles.barWrap}
        ref={barRef}
        style={{
          opacity: barVisible ? 1 : 0,
          pointerEvents: barVisible ? "auto" : "none",
          transition: "opacity " + design.playerBarFadeMs + "ms ease"
        }}
      >
        <MemoPlayerBar
          variant="lyrics"
          onOpenLyrics={openLyrics}
          listVisible={panelOpen}
          onToggleList={toggleList}
          forceHidden={!barVisible}
          onInteractionChange={onInteraction}
        />
      </div>

      {!barVisible ? (
        <div
          className={styles.hotStrip}
          onMouseEnter={showBar}
          onClick={showBar}
          title="显示播放条"
        />
      ) : null}

      {panelOpen ? (
        <div ref={panelRef} className={styles.panelWrap}>
          <PlaylistPanel variant="lyrics" onClose={() => setPanelOpen(false)} />
        </div>
      ) : null}
    </div>
  );
}