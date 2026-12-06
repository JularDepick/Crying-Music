"use client";

import { useEffect, useRef, useState } from "react";
import type { Entry, SortKey } from "@/lib/types";
import { design } from "@/lib/design";
import { int2mmss } from "@/lib/format";
import { useApp } from "./useApp";
import { useCover } from "./useCover";
import { Icon } from "./Icon";
import { IconButton, ScrollBar } from "./ui";
import PlayingBars from "./PlayingBars";
import styles from "./list.module.css";

/* 排序表头: 曲名与歌手为四态循环按钮, 时长为独立切换 */
export function SortHeader({ listId }: { listId: string }) {
  const { store } = useApp();
  const sort = store.sortOf(listId);
  const ratios = design.listColumnRatios;
  const step = sort.step;
  const nameKey: SortKey = step >= 2 ? "singer" : "songname";
  const nameAsc = step < 0 ? true : step === 0 || step === 2;
  const nameActive = step >= 0 && sort.key === nameKey && sort.asc === nameAsc;
  const durationIcon = sort.key === "duration" ? (sort.asc ? "listview/upsort" : "listview/downsort") : "listview/justsort";

  return (
    <div className={styles.sortHead}>
      <div className={styles.sortCol} style={{ width: ratios[0] * 100 + "%" }}>
        <button type="button" className={styles.sortBtn + " " + styles.sortPad} onClick={() => store.cycleNameSort(listId)}>
          {step >= 2 ? "歌手" : "歌名"}
          <Icon name={nameActive ? (nameAsc ? "listview/upsort" : "listview/downsort") : "listview/justsort"} size={10} color="var(--btn-icon-color)" />
        </button>
      </div>
      <div className={styles.sortCol} style={{ width: ratios[1] * 100 + "%" }}>
        <button type="button" className={styles.sortBtn} onClick={() => store.setSort(listId, "duration")}>
          时长
          <Icon name={durationIcon} size={10} color="var(--btn-icon-color)" />
        </button>
      </div>
    </div>
  );
}

/* 命中关键字着色: 大小写不敏感, 只标记第一处 */
function Highlight({ text, keyword }: { text: string; keyword?: string }) {
  if (keyword === undefined || keyword === "") {
    return <>{text}</>;
  }
  const at = text.toLowerCase().indexOf(keyword.toLowerCase());
  if (at < 0) {
    return <>{text}</>;
  }
  return (
    <>
      {text.slice(0, at)}
      <mark className={styles.mark}>{text.slice(at, at + keyword.length)}</mark>
      {text.slice(at + keyword.length)}
    </>
  );
}

function SongRow({
  entry,
  index,
  listId,
  entries,
  onLocate,
  highlight
}: {
  entry: Entry;
  index: number;
  listId: string;
  entries: Entry[];
  onLocate?: (entry: Entry) => void;
  highlight?: string;
}) {
  const { state, store } = useApp();
  const cover = useCover(entry);
  const batch = store.batchOf(listId);
  const checked = state.checked.includes(entry.key);
  const selected = store.selectionOf(listId) === entry.key;
  const playingRow = state.currentKey === entry.key;
  const liked = state.liked.includes(entry.key);

  const rowClick = () => {
    if (batch) {
      store.toggleChecked(entry.key);
      return;
    }
    store.select(listId, entry.key);
  };

  const rowDouble = () => {
    if (batch || playingRow) {
      return;
    }
    store.playRow(entry, entries);
  };

  return (
    <div
      className={
        styles.row +
        " " + styles.rowHover +
        (index % 2 === 1 ? " " + styles.rowOdd : "") +
        (selected || checked ? " " + styles.rowSelected : "")
      }
      onClick={rowClick}
      onDoubleClick={rowDouble}
      title={entry.songname}
    >
      <div className={styles.rowInner}>
        {batch ? (
          <button
            type="button"
            className={styles.check + (checked ? " " + styles.checkOn : "")}
            title={checked ? "取消勾选" : "勾选"}
            onClick={(event) => {
              event.stopPropagation();
              store.toggleChecked(entry.key);
            }}
          >
            {checked ? <Icon name="function/checked_stark" size={8} color="var(--main-area-color)" /> : null}
          </button>
        ) : null}

        <button
          type="button"
          className={styles.cover}
          title={playingRow ? (state.playing ? "暂停" : "播放") : "播放这一行"}
          onClick={(event) => {
            event.stopPropagation();
            if (batch) {
              store.toggleChecked(entry.key);
              return;
            }
            if (playingRow) {
              store.togglePlay();
              return;
            }
            store.playRow(entry, entries);
          }}
          onDoubleClick={(event) => event.stopPropagation()}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className={styles.coverImg} src={cover} alt="" loading="lazy" decoding="async" />
          <span className={styles.coverMask + (!batch && (playingRow || selected) ? " " + styles.coverMaskOn : "")} />
          {!batch ? (
            <span className={styles.coverIcon}>
              <Icon name={playingRow && state.playing ? "playerbar/pause" : "playerbar/play"} size={17} color="var(--btn-hover-color)" />
            </span>
          ) : null}
          {!batch && playingRow ? (
            <span className={styles.coverBars}>
              <PlayingBars active={state.playing} size={17} />
            </span>
          ) : null}
        </button>

        <div className={styles.textCol}>
          <span className={styles.songName + (playingRow ? " " + styles.playingText : "")}>
            <Highlight text={entry.songname} keyword={highlight} />
          </span>
          <span className={styles.singer + (playingRow ? " " + styles.playingText : "")}>
            <Highlight text={entry.singer} keyword={highlight} />
          </span>
        </div>

        <div className={styles.actions}>
          {!batch ? (
            <IconButton
              name={liked ? "function/liked" : "function/like"}
              size={20}
              title={liked ? "取消喜欢" : "喜欢"}
              color={liked ? "var(--btn-icon-red)" : "var(--btn-icon-color)"}
              onClick={() => store.toggleLiked(entry.key)}
            />
          ) : null}
          {!batch ? (
            <span className={styles.hoverOnly}>
              <IconButton name="function/addinto" size={20} title="下一首播放" onClick={() => store.insertNext(entry)} />
            </span>
          ) : null}
          {onLocate ? (
            <span className={styles.hoverOnly}>
              <IconButton name="function/jump2playing" size={18} title="回到来源页并定位" onClick={() => onLocate(entry)} />
            </span>
          ) : null}
        </div>

        <div className={styles.durationCol + (playingRow ? " " + styles.playingText : "")}>
          {int2mmss(entry.duration)}
        </div>
      </div>
    </div>
  );
}

/* 列表: 行委托, 细滚动条与右下角两枚悬浮按钮 */
export default function SongList({
  listId,
  entries,
  onLocate,
  highlight
}: {
  listId: string;
  entries: Entry[];
  onLocate?: (entry: Entry) => void;
  highlight?: string;
}) {
  const { state, store } = useApp();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewHeight, setViewHeight] = useState(0);

  useEffect(() => {
    const el = scrollRef.current;
    if (el === null) {
      return;
    }
    setViewHeight(el.clientHeight);
    const observer = new ResizeObserver(() => setViewHeight(el.clientHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  /* 只在搜索结果回跳时滚动定位, 普通单击选中不滚动列表 */
  const locate = state.locate;
  useEffect(() => {
    if (locate === null || locate.listId !== listId) {
      return;
    }
    const index = entries.findIndex((one) => one.key === locate.key);
    const el = scrollRef.current;
    if (el !== null && index >= 0) {
      el.scrollTo({ top: Math.max(0, index * 60 - el.clientHeight / 2 + 30), behavior: "smooth" });
    }
    store.clearLocate();
  }, [locate, listId, entries, store]);

  const playingIndex = entries.findIndex((one) => one.key === state.currentKey);
  const rowTop = playingIndex * 60;
  const playingOutOfView = playingIndex >= 0 && (rowTop + 60 <= scrollTop || rowTop >= scrollTop + viewHeight);

  return (
    <div className={styles.listArea}>
      <div
        className={styles.listScroll}
        ref={scrollRef}
        onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
      >
        {entries.length === 0 ? <div className={styles.empty}>暂无歌曲</div> : null}
        {entries.map((entry, index) => (
          <SongRow
            key={entry.key}
            entry={entry}
            index={index}
            listId={listId}
            entries={entries}
            onLocate={onLocate}
            highlight={highlight}
          />
        ))}
        {onLocate ? (
          <div className={styles.footer}>{entries.length > 0 ? "共命中 " + entries.length + " 条" : "没有匹配的歌曲"}</div>
        ) : null}
      </div>
      <ScrollBar targetRef={scrollRef} deps={[entries.length]} />
      <div className={styles.jumpColumn}>
        {playingOutOfView ? (
          <button
            type="button"
            className={styles.jumpBtn}
            title="定位到当前播放"
            onClick={() => {
              store.select(listId, state.currentKey);
              scrollRef.current?.scrollTo({ top: Math.max(0, playingIndex * 60 - 8), behavior: "smooth" });
            }}
          >
            <Icon name="function/jump2playing" size={20} color="currentColor" />
          </button>
        ) : null}
        {scrollTop >= 32 ? (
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
    </div>
  );
}