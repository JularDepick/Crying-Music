"use client";

import { useEffect, useState } from "react";
import { useApp } from "./useApp";
import { themeVars } from "@/lib/theme";
import { design } from "@/lib/design";
import { useNarrow } from "./useNarrow";
import Sidebar from "./Sidebar";
import TopNav from "./TopNav";
import PlayerBar from "./PlayerBar";
import PlaylistPanel from "./PlaylistPanel";
import LyricsPage from "./LyricsPage";
import HomePage from "./pages/HomePage";
import ListPage from "./pages/ListPage";
import ResultPage from "./pages/ResultPage";
import SettingsPage from "./pages/SettingsPage";
import ThemePage from "./pages/ThemePage";
import styles from "./shell.module.css";

/* 单页应用外壳: 侧栏, 顶栏, 页面, 播放栏, 播放列表面板, 歌词页与全局反馈 */
export default function AppShell() {
  const { state, store } = useApp();
  const [mounted, setMounted] = useState(false);
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const narrow = useNarrow();

  /* 播放列表面板: 区域外点击与切换页面时收起, 播放条上的开关按钮豁免 */
  useEffect(() => {
    if (!panelOpen) {
      return;
    }
    const onDown = (event: PointerEvent) => {
      const el = event.target as Element | null;
      if (el === null) {
        return;
      }
      if (el.closest("[data-panel-host]") !== null || el.closest("[data-playerbar]") !== null) {
        return;
      }
      setPanelOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPanelOpen(false);
      }
    };
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [panelOpen]);

  useEffect(() => {
    setPanelOpen(false);
  }, [state.page]);

  useEffect(() => {
    setMounted(true);
  }, []);

  /* 全局快捷键: 输入框聚焦时不响应; 空格默认滚动被拦掉 */
  useEffect(() => {
    const isTyping = (target: EventTarget | null): boolean => {
      const el = target as HTMLElement | null;
      if (el === null) {
        return false;
      }
      const tag = el.tagName.toLowerCase();
      return tag === "input" || tag === "textarea" || tag === "select" || el.isContentEditable;
    };
    const matches = (event: KeyboardEvent, sequence: string): boolean => {
      const parts = sequence.split("+");
      const key = parts.pop() ?? "";
      const needCtrl = parts.includes("Ctrl");
      const needAlt = parts.includes("Alt");
      const needShift = parts.includes("Shift");
      if (event.ctrlKey !== needCtrl && !(needCtrl && event.metaKey)) {
        return false;
      }
      if (needCtrl && event.metaKey && !event.ctrlKey) {
        /* Meta 视作 Ctrl, 兼容 macOS */
      } else if (event.ctrlKey !== needCtrl) {
        return false;
      }
      if (event.altKey !== needAlt || event.shiftKey !== needShift) {
        return false;
      }
      const code = event.code;
      if (key === "Space") {
        return code === "Space";
      }
      if (key === "ArrowUp" || key === "ArrowDown" || key === "ArrowLeft" || key === "ArrowRight") {
        return event.key === key;
      }
      if (key === ",") {
        return code === "Comma";
      }
      if (key === ".") {
        return code === "Period";
      }
      if (/^[A-Z]$/.test(key)) {
        return code === "Key" + key;
      }
      if (/^\d$/.test(key)) {
        return code === "Digit" + key;
      }
      return event.key.toUpperCase() === key.toUpperCase();
    };

    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event.target)) {
        return;
      }
      const actions: { id: string; run: () => void }[] = [
        { id: "playPause", run: () => store.togglePlay() },
        { id: "prevSong", run: () => store.playPrev() },
        { id: "nextSong", run: () => store.playNext(false) },
        { id: "volumeUp", run: () => store.changeVolume(design.volumeStep) },
        { id: "volumeDown", run: () => store.changeVolume(-design.volumeStep) }
      ];
      for (const action of actions) {
        if (matches(event, store.shortcutKeyOf(action.id))) {
          event.preventDefault();
          action.run();
          return;
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [store]);

  /* 页面失去焦点时收起子面板, 并把输入焦点交还 */
  useEffect(() => {
    const onBlur = () => window.dispatchEvent(new Event("cm:subs-hide"));
    const onDown = (event: PointerEvent) => {
      const el = event.target as HTMLElement | null;
      if (el === null) {
        return;
      }
      const tag = el.tagName.toLowerCase();
      if (tag !== "input" && tag !== "textarea" && !el.isContentEditable) {
        const active = document.activeElement as HTMLElement | null;
        if (active !== null && (active.tagName.toLowerCase() === "input" || active.tagName.toLowerCase() === "textarea")) {
          active.blur();
        }
      }
    };
    window.addEventListener("blur", onBlur);
    document.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("pointerdown", onDown);
    };
  }, []);

  if (!mounted) {
    return <div className="boot" />;
  }

  const lyricsFont = state.ui.lyricsFont;
  const spread = state.ui.sidebarSpread && !narrow;
  const vars = themeVars(state.ui.themeId) as React.CSSProperties;

  const page = (() => {
    switch (state.page) {
      case "home":
        return <HomePage />;
      case "likedlist":
        return <ListPage kind="liked" />;
      case "recentlist":
        return <ListPage kind="recent" />;
      case "result":
        return <ResultPage />;
      case "settings":
        return <SettingsPage />;
      case "theme":
        return <ThemePage />;
      default:
        return <HomePage />;
    }
  })();

  return (
    <div
      className={styles.app}
      style={{
        ...vars,
        "--sidebar-w": spread ? "var(--sidebar-wide)" : "var(--sidebar-narrow)",
        "--lyrics-font": lyricsFont === "" ? "var(--default-ui-font)" : lyricsFont
      } as React.CSSProperties}
    >
      <Sidebar />
      <TopNav />
      <main className={styles.main}>
        {page}
        {panelOpen ? (
          <div className={styles.panelHost} data-panel-host>
            <PlaylistPanel variant="main" />
          </div>
        ) : null}
      </main>

      <PlayerBar
        variant="main"
        onOpenLyrics={() => {
          setPanelOpen(false);
          setLyricsOpen(true);
        }}
        listVisible={panelOpen}
        onToggleList={() => setPanelOpen(!panelOpen)}
      />

      {lyricsOpen ? <LyricsPage onClose={() => setLyricsOpen(false)} /> : null}

      {state.loading.using ? (
        <div className={styles.loadingBar}>
          <div className={styles.loadingFill} style={{ width: state.loading.value + "%" }} />
        </div>
      ) : null}

      {state.toast !== null ? <div className={styles.toast}>{state.toast.text}</div> : null}
    </div>
  );
}