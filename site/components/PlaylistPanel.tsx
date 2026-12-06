"use client";

import { useEffect, useRef, useState } from "react";
import { useApp } from "./useApp";
import { Icon } from "./Icon";
import { IconButton, ConfirmButton, ScrollBar } from "./ui";
import { useCover } from "./useCover";
import styles from "./player.module.css";
import type { Entry } from "@/lib/types";

function PanelRow({
  entry,
  index,
  playingKey,
  playing,
  selected,
  onSelect,
  onPlay,
  onRemove
}: {
  entry: Entry;
  index: number;
  playingKey: string;
  playing: boolean;
  selected: boolean;
  onSelect: () => void;
  onPlay: () => void;
  onRemove: () => void;
}) {
  const cover = useCover(entry);
  const isPlaying = entry.key === playingKey;
  void playing;
  return (
    <div
      className={
        styles.panelRow +
        (index % 2 === 1 ? " " + styles.panelRowOdd : "") +
        (selected ? " " + styles.panelRowSelected : "")
      }
    >
      <button type="button" className={styles.panelCoverBtn} title="播放这一行" onClick={onPlay}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={styles.panelCover} src={cover} alt="" loading="lazy" decoding="async" />
      </button>
      <div className={styles.panelText + (isPlaying ? " " + styles.panelPlaying : "")}>
        <span title={entry.songname}>{entry.songname}</span>
        <small>{entry.singer}</small>
      </div>
      <button
        type="button"
        className={styles.panelActions}
        aria-label="选中, 双击播放"
        onClick={onSelect}
        onDoubleClick={onPlay}
        title="双击播放"
      />
      {!isPlaying ? (
        <span className={styles.panelRemove}>
          <IconButton name="function/delete" size={16} title="从队列移除" onClick={onRemove} />
        </span>
      ) : null}
    </div>
  );
}

/* 播放列表面板: 主界面与歌词页各一份实例, 头部开关由宿主给出 */
export default function PlaylistPanel({
  variant,
  onClose
}: {
  variant: "main" | "lyrics";
  onClose?: () => void;
}) {
  const { state, store } = useApp();
  const listRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const currentIndex = state.queue.findIndex((one) => one.key === state.currentKey);
  const selectedKey = state.selected["playlist"] ?? "";

  const scrollToRow = (index: number) => {
    const el = listRef.current;
    if (el === null || index < 0) {
      return;
    }
    el.scrollTo({ top: Math.max(0, index * 60 - 8), behavior: "smooth" });
  };

  const rowOutOfView = (index: number): boolean => {
    const el = listRef.current;
    if (el === null || index < 0) {
      return false;
    }
    const top = index * 60;
    const bottom = top + 60;
    return bottom <= el.scrollTop || top >= el.scrollTop + el.clientHeight;
  };

  useEffect(() => {
    if (currentIndex >= 0 && state.playing) {
      scrollToRow(currentIndex);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.currentKey]);

  return (
    <div
      className={styles.panel + (variant === "lyrics" ? " " + styles.panelLyrics : "")}
      onClick={(event) => event.stopPropagation()}
      onWheel={(event) => event.stopPropagation()}
    >
      <div className={styles.panelHead}>
        <span className={styles.panelTitle}>播放列表</span>
        <span className={styles.panelCount}>共 {state.queue.length} 首</span>
        {variant === "main" ? (
          <ConfirmButton
            label="清空列表"
            confirmLabel="确认清空"
            width={80}
            onConfirm={() => store.clearQueue()}
          />
        ) : null}
        {onClose ? <IconButton name="function/close" size={16} title="收起面板" onClick={onClose} /> : null}
      </div>

      <div className={styles.panelListWrap}>
        <div
          className={styles.panelList}
          ref={listRef}
          onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
        >
          {state.queue.length === 0 ? (
            <div className={styles.panelEmpty}>播放列表为空</div>
          ) : (
            state.queue.map((entry, index) => (
              <PanelRow
                key={entry.key + ":" + index}
                entry={entry}
                index={index}
                playingKey={state.currentKey}
                playing={state.playing}
                selected={selectedKey === entry.key}
                onSelect={() => store.select("playlist", entry.key)}
                onPlay={() => {
                  store.select("playlist", entry.key);
                  void store.playEntry(entry);
                }}
                onRemove={() => store.removeFromQueue(entry.key)}
              />
            ))
          )}
        </div>
        <ScrollBar targetRef={listRef} deps={[state.queue.length]} />
        <div className={styles.panelJump}>
          {rowOutOfView(currentIndex) && currentIndex >= 0 ? (
            <button
              type="button"
              className={styles.jumpBtn}
              title="定位到当前播放"
              onClick={() => {
                store.select("playlist", state.currentKey);
                scrollToRow(currentIndex);
              }}
            >
              <Icon name="function/jump2playing" size={20} color="currentColor" />
            </button>
          ) : null}
          {scrollTop > 0 ? (
            <button
              type="button"
              className={styles.jumpBtn}
              title="回到顶部"
              onClick={() => listRef.current?.scrollTo({ top: 0, behavior: "smooth" })}
            >
              <Icon name="function/jump2top" size={20} color="currentColor" />
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}