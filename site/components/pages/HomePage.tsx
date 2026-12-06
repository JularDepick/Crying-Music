"use client";

import { useEffect, useRef, useState } from "react";
import { useApp } from "../useApp";
import { useCover } from "../useCover";
import { Icon } from "../Icon";
import { PillButton, ScrollBar } from "../ui";
import PlayingBars from "../PlayingBars";
import styles from "../list.module.css";
import { online } from "@/lib/online";
import type { Entry } from "@/lib/types";
import { design } from "@/lib/design";

function Card({ entry, entries }: { entry: Entry; entries: Entry[] }) {
  const { state, store } = useApp();
  const cover = useCover(entry);
  const playingRow = state.currentKey === entry.key;

  return (
    <div className={styles.card + (playingRow ? " " + styles.cardPlaying : "")}>
      <div className={styles.cardCover}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={styles.cardImg} src={cover} alt="" loading="lazy" decoding="async" />
        <span className={styles.cardMask + (playingRow ? " " + styles.cardMaskOn : "")} />
        <button
          type="button"
          className={styles.cardPlay}
          title={playingRow ? (state.playing ? "暂停" : "播放") : "播放"}
          onClick={() => {
            if (playingRow) {
              store.togglePlay();
              return;
            }
            store.playRow(entry, entries);
          }}
        >
          <Icon name={playingRow && state.playing ? "playerbar/pause" : "playerbar/play"} size={54} color="#fff" />
        </button>
        <span className={styles.cardBars}>
          <PlayingBars active={state.playing} size={54} />
        </span>
      </div>
      <span className={styles.cardName + (playingRow ? " " + styles.cardPlayingText : "")} title={entry.songname}>
        {entry.songname}
      </span>
      <span className={styles.cardSinger + (playingRow ? " " + styles.cardPlayingText : "")} title={entry.singer}>
        {entry.singer}
      </span>
    </div>
  );
}

/* 首页推荐: 在线曲库封面网格, 四档排序, 播放全部与刷新, 两枚悬浮按钮 */
export default function HomePage() {
  const { state, store } = useApp();
  const entries = store.entriesFor("home");
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewHeight, setViewHeight] = useState(0);
  const [columns, setColumns] = useState(1);
  const step = state.homeSort;
  const label = step === 1 || step === 2 ? "歌名" : "歌手";
  const up = step === 1 || step === 3;
  const tip =
    online.loadState === 3
      ? "在线曲库加载失败, 点击重试"
      : online.loadState === 2
        ? "在线曲库暂无曲目"
        : "正在加载在线曲库...";

  useEffect(() => {
    const el = scrollRef.current;
    const inner = innerRef.current;
    if (el === null || inner === null) {
      return;
    }
    const update = () => {
      setViewHeight(el.clientHeight);
      const width = inner.clientWidth;
      setColumns(
        Math.max(
          1,
          Math.floor((width + design.homeCardSpacing) / (design.homeCardWidth + design.homeCardSpacing))
        )
      );
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    observer.observe(inner);
    return () => observer.disconnect();
  }, []);

  const playingIndex = entries.findIndex((one) => one.key === state.currentKey);
  const rowPitch = design.homeCardWidth + 54;
  const rowTop = playingIndex >= 0 ? Math.floor(playingIndex / columns) * rowPitch : -1;
  const playingOutOfView = playingIndex >= 0 && (rowTop + rowPitch <= scrollTop || rowTop >= scrollTop + viewHeight);

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>首页推荐</h1>
        <div className={styles.functionRow}>
          {entries.length > 0 ? (
            <PillButton width={100} onClick={() => void store.playAll(entries, entries[0].key)}>
              <Icon name="playerbar/play" size={15} />
              播放全部
            </PillButton>
          ) : null}
          <PillButton width={80} active={step !== 1} onClick={() => store.cycleHomeSort()}>
            {label}
            <Icon name={up ? "listview/upsort" : "listview/downsort"} size={10} color="var(--btn-icon-color)" />
          </PillButton>
          <PillButton width={80} disabled={online.fetching} onClick={() => store.refreshCatalog()}>
            <Icon name="topnavbar/refresh" size={15} />
            刷新
          </PillButton>
        </div>
      </div>

      <div className={styles.gridHost}>
        <div className={styles.grid} ref={scrollRef} onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}>
          <div className={styles.gridInner} ref={innerRef}>
            {entries.map((entry) => (
              <Card key={entry.key} entry={entry} entries={entries} />
            ))}
          </div>
        </div>
        {entries.length === 0 ? (
          <div
            className={styles.emptyTip + (online.loadState === 3 ? " " + styles.emptyTipClickable : "")}
            onClick={() => {
              if (online.loadState === 3) {
                store.refreshCatalog();
              }
            }}
          >
            {tip}
          </div>
        ) : null}
        <div className={styles.jumpColumn}>
          {playingOutOfView ? (
            <button
              type="button"
              className={styles.jumpBtn}
              title="定位到当前播放"
              onClick={() => scrollRef.current?.scrollTo({ top: Math.max(0, rowTop - 8), behavior: "smooth" })}
            >
              <Icon name="function/jump2playing" size={20} color="currentColor" />
            </button>
          ) : null}
          {scrollTop > 0 ? (
            <button
              type="button"
              className={styles.jumpBtn}
              title="回到顶部"
              onClick={() => scrollRef.current?.scrollTo({ top: 0, behavior: "smooth" })}
            >
              <Icon name="function/jump2top" size={20} color="currentColor" />
            </button>
          ) : null}
        </div>
        <ScrollBar targetRef={scrollRef} deps={[entries.length]} />
      </div>
    </div>
  );
}