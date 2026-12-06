"use client";

import { useApp } from "../useApp";
import SongList from "../SongList";
import styles from "../list.module.css";

/* 搜索结果页: 只由搜索进入, 不写界面状态; 行内可回到来源页并定位 */
export default function ResultPage() {
  const { state, store } = useApp();
  const result = state.result;
  const entries = result?.list ?? [];

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>搜索结果</h1>
        <div className={styles.functionRow}>
          <span style={{ fontSize: 13, color: "var(--btn-icon-color)" }}>
            {result === null ? "" : "关键字 " + result.keyword}
          </span>
        </div>
      </div>
      <SongList
        listId="result"
        entries={entries}
        highlight={result?.keyword}
        onLocate={(entry) => {
          if (result === null) {
            return;
          }
          const target = result.origin;
          store.back();
          store.select(target, entry.key);
          store.requestLocate(target, entry.key);
        }}
      />
    </div>
  );
}