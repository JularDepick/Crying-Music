"use client";

import { presets } from "@/lib/theme";
import { useApp } from "../useApp";
import { ScrollBar } from "../ui";
import styles from "../list.module.css";
import { useRef } from "react";

/* 主题页: 六套预设, 点选即换肤并记为界面偏好 */
export default function ThemePage() {
  const { state, store } = useApp();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const current = state.ui.themeId;

  return (
    <div className={styles.page}>
      <div className={styles.themeHeader}>
        <h1 className={styles.title}>主题</h1>
        <p className={styles.themeDesc}>
          选择一套预设配色, 立即生效并记为界面偏好; 应用启动时按该偏好恢复配色
        </p>
      </div>
      <div className={styles.themeGrid}>
        <div className={styles.themeScroll} ref={scrollRef}>
          <div className={styles.themeFlow}>
          {presets.map((preset) => {
            const colors = preset.colors;
            const isCurrent = preset.id === current;
            return (
              <button
                key={preset.id}
                type="button"
                className={styles.themeCard + (isCurrent ? " " + styles.themeCardCurrent : "")}
                style={{ background: colors.mainAreaColor }}
                onClick={() => store.setTheme(preset.id)}
                title={preset.label}
              >
                <span className={styles.themeCardHover} />
                <span className={styles.themeSwatch} style={{ background: colors.canvasColor }}>
                  <span className={styles.themeSwatchRow} style={{ background: colors.mainAreaColor }} />
                  <span className={styles.themeSwatchRow} style={{ background: colors.hoverDarkColor }} />
                  <span
                    className={styles.themeSwatchRow}
                    style={{ background: colors.btnHoverColor, width: "62%" }}
                  />
                </span>
                <span className={styles.themeInfo}>
                  <span className={styles.themeLabel} style={{ color: colors.btnIconColor }}>
                    {preset.label}
                  </span>
                  <span
                    className={styles.themeState}
                    style={{ color: isCurrent ? "var(--chose-cyan-color)" : colors.btnIconColor }}
                  >
                    {isCurrent ? "使用中" : "点击切换"}
                  </span>
                </span>
              </button>
            );
          })}
          </div>
        </div>
        <ScrollBar targetRef={scrollRef} deps={[presets.length]} />
      </div>
    </div>
  );
}