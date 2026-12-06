"use client";

import { useRef } from "react";
import type { RouteId } from "@/lib/types";
import { appInfo, authorInfo } from "@/lib/design";
import { useApp } from "./useApp";
import { Icon } from "./Icon";
import { IconButton } from "./ui";
import { useNarrow } from "./useNarrow";
import styles from "./shell.module.css";

const NAV: { id: RouteId; icon: string; label: string }[] = [
  { id: "home", icon: "leftsidebar/home", label: "首页推荐" },
  { id: "likedlist", icon: "leftsidebar/likedlist", label: "我的喜欢" },
  { id: "recentlist", icon: "leftsidebar/recentlist", label: "最近播放" }
];

export default function Sidebar() {
  const { state, store } = useApp();
  const dragRef = useRef<{ x: number; spread: boolean } | null>(null);
  const narrow = useNarrow();
  const spread = state.ui.sidebarSpread && !narrow;

  return (
    <aside className={styles.sidebar}>
      <div
        className={styles.sidebarHandle}
        title="拖动展开或收起左侧栏"
        onPointerDown={(event) => {
          dragRef.current = { x: event.clientX, spread };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const start = dragRef.current;
          if (start === null) {
            return;
          }
          const delta = event.clientX - start.x;
          if (delta < -12 && start.spread) {
            store.setSidebar(false);
            dragRef.current = null;
          } else if (delta > 12 && !start.spread) {
            store.setSidebar(true);
            dragRef.current = null;
          }
        }}
        onPointerUp={() => {
          dragRef.current = null;
        }}
      />

      <nav className={styles.nav}>
        {NAV.map((one) => {
          const active = state.page === one.id;
          return (
            <button
              key={one.id}
              type="button"
              title={spread ? undefined : one.label}
              className={
                styles.navItem +
                (active ? " " + styles.navItemActive : "") +
                (spread ? "" : " " + styles.navCollapsed)
              }
              onClick={() => store.jump(one.id)}
            >
              <Icon
                name={one.icon + (active ? "_ed" : "")}
                size={25}
                color={active ? "var(--btn-hover-color)" : "var(--btn-icon-color)"}
              />
              {spread ? <span>{one.label}</span> : null}
            </button>
          );
        })}
      </nav>

      <div className={styles.foot + (spread ? "" : " " + styles.footCollapsed)}>
        <IconButton
          name={spread ? "leftsidebar/spreaded" : "leftsidebar/spread"}
          size={20}
          title={spread ? "收起左侧栏" : "展开左侧栏"}
          onClick={() => store.setSidebar(!spread)}
        />
        {spread ? (
          <>
            <IconButton name="leftsidebar/settings" size={20} title="设置" onClick={() => store.jump("settings")} />
            <IconButton name="leftsidebar/theme" size={20} title="主题" onClick={() => store.jump("theme")} />
          </>
        ) : null}
      </div>

      {spread ? (
        <div className={styles.brand} title={appInfo.name + " · " + authorInfo.name}>
          {appInfo.name} · {authorInfo.name}
        </div>
      ) : null}
    </aside>
  );
}