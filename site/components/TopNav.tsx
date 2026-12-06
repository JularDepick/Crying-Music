"use client";

import { useState } from "react";
import { useApp } from "./useApp";
import { Icon } from "./Icon";
import { IconButton } from "./ui";
import styles from "./shell.module.css";

/* 顶栏: 后退, 前进, 刷新与搜索; 不做浏览器之外的窗口操控 */
export default function TopNav() {
  const { state, store } = useApp();
  const [keyword, setKeyword] = useState("");

  return (
    <header className={styles.topNav}>
      <div className={styles.hisButtons}>
        <IconButton
          name="topnavbar/backward"
          title="后退"
          disabled={state.history.length === 0}
          color={state.history.length === 0 ? "var(--forbd-dark-color)" : undefined}
          onClick={() => store.back()}
        />
        <IconButton
          name="topnavbar/forward"
          title="前进"
          disabled={state.future.length === 0}
          color={state.future.length === 0 ? "var(--forbd-dark-color)" : undefined}
          onClick={() => store.forward()}
        />
        <IconButton name="topnavbar/refresh" title="刷新当前页" onClick={() => store.refreshPage()} />
      </div>

      <div className={styles.searchArea}>
        <input
          className={styles.searchInput}
          value={keyword}
          placeholder="搜索音乐"
          aria-label="搜索音乐"
          onChange={(event) => setKeyword(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              store.search(keyword);
            }
          }}
        />
        <button type="button" className={styles.searchBtn} title="搜索" onClick={() => store.search(keyword)}>
          <Icon name="topnavbar/search" size={20} />
        </button>
      </div>
    </header>
  );
}