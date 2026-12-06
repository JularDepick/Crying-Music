"use client";

import { useEffect, useRef, useState } from "react";
import { useApp } from "../useApp";
import { appInfo, authorInfo, design } from "@/lib/design";
import { online } from "@/lib/online";
import { fileSize2text } from "@/lib/format";
import { PillButton, Choose, ScrollBar, Select, Switch, TabButton } from "../ui";
import styles from "../list.module.css";
import settings from "./settings.module.css";

const FONT_OPTIONS = [
  { label: "跟随系统", value: "" },
  { label: "System UI", value: "system-ui, -apple-system, Segoe UI, sans-serif" },
  { label: "Microsoft YaHei", value: '"Microsoft YaHei", "PingFang SC", sans-serif' },
  { label: "PingFang SC", value: '"PingFang SC", "Microsoft YaHei", sans-serif' },
  { label: "SimSun", value: '"SimSun", "Songti SC", serif' },
  { label: "KaiTi", value: '"KaiTi", "Kaiti SC", serif' },
  { label: "Arial", value: "Arial, Helvetica, sans-serif" },
  { label: "Georgia", value: "Georgia, serif" }
];

const THIRD_PARTY = [
  { name: "Next.js", license: "MIT", url: "https://github.com/vercel/next.js" },
  { name: "React", license: "MIT", url: "https://github.com/facebook/react" },
  { name: "React DOM", license: "MIT", url: "https://github.com/facebook/react" }
];

const FONT_SIZES = Array.from(
  { length: Math.round((design.lyricsFontSizeMax - design.lyricsFontSizeMin) / design.lyricsFontSizeStep) + 1 },
  (_, i) => design.lyricsFontSizeMin + i * design.lyricsFontSizeStep
);

/* 设置: 歌词, 按键绑定, 关于与许可三组; 桌面端的播放策略与下载分组不适用于 web 端 */
export default function SettingsPage() {
  const { state, store } = useApp();
  const tab = state.settingsTab;
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [capturing, setCapturing] = useState("");
  const [preview, setPreview] = useState("");

  useEffect(() => {
    if (capturing === "") {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === "Escape") {
        setCapturing("");
        setPreview("");
        return;
      }
      const parts: string[] = [];
      if (event.ctrlKey || event.metaKey) {
        parts.push("Ctrl");
      }
      if (event.altKey) {
        parts.push("Alt");
      }
      if (event.shiftKey) {
        parts.push("Shift");
      }
      if (["Control", "Alt", "Shift", "Meta"].includes(event.key)) {
        setPreview(parts.length > 0 ? parts.join("+") + "+" : "");
        return;
      }
      let name = "";
      if (event.code === "Space") {
        name = "Space";
      } else if (event.code.startsWith("Key")) {
        name = event.code.slice(3);
      } else if (event.code.startsWith("Digit")) {
        name = event.code.slice(5);
      } else if (/^F\d{1,2}$/.test(event.code)) {
        name = event.code;
      } else if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) {
        name = event.key;
      } else if (event.key.length === 1) {
        name = event.key.toUpperCase();
      }
      if (name === "") {
        setPreview(parts.length > 0 ? parts.join("+") + "+" : "");
        return;
      }
      const sequence = [...parts, name].join("+");
      if (!store.setShortcutKey(capturing, sequence)) {
        store.showToast("该组合已被其它动作占用");
      }
      setCapturing("");
      setPreview("");
    };
    /* 点到别处即取消录制, 不留下收不到键的录制态 */
    const onDown = () => {
      setCapturing("");
      setPreview("");
    };
    window.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [capturing, store]);

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>设置</h1>
        <div className={styles.tabs}>
          <TabButton label="歌词" selected={tab === "lyrics"} onClick={() => store.setSettingsTab("lyrics")} />
          <TabButton label="按键绑定" selected={tab === "keys"} onClick={() => store.setSettingsTab("keys")} />
          <TabButton label="关于" selected={tab === "about"} onClick={() => store.setSettingsTab("about")} />
        </div>
      </div>

      <div className={settings.body}>
        <div className={settings.scroller} ref={scrollRef}>
        {tab === "lyrics" ? (
          <div className={settings.section}>
            <span className={settings.label}>歌词增强</span>
            <Switch checked={state.ui.lyricsEnhanced} onChange={(on) => store.setLyricsEnhanced(on)} />
            <p className={settings.note}>
              开启后优先取增强歌词, 当前行按词级时间戳逐字着色; 取不到增强歌词时自动退回普通歌词, 只剩行级高亮.
            </p>

            <span className={settings.label}>歌词页字体</span>
            <Select options={FONT_OPTIONS} value={state.ui.lyricsFont} onChange={(v) => store.setUi({ lyricsFont: v })} />
            <p className={settings.note}>只作用于全屏歌词页, 与界面字体相互独立.</p>

            <span className={settings.label}>歌词字号</span>
            <Choose
              value={state.ui.lyricsFontSize}
              options={FONT_SIZES.map((size) => ({ label: String(size), value: size }))}
              onChange={(v) => store.setLyricsFontSize(v)}
            />
            <p className={settings.note}>歌词页内也可以用右键菜单随时调整字号, 当前行颜色与锚定位置.</p>
          </div>
        ) : null}

        {tab === "keys" ? (
          <div className={settings.section}>
            <span className={settings.label}>按键绑定</span>
            {design.shortcutActions.map((action) => {
              const key = capturing === action.id ? preview || "按下组合键" : store.shortcutKeyOf(action.id);
              const custom = store.shortcutIsCustom(action.id);
              return (
                <div key={action.id} className={settings.keyRow}>
                  <span className={settings.keyLabel}>{action.label}</span>
                  <button
                    type="button"
                    className={settings.keyCombo + (capturing === action.id || custom ? " " + settings.keyComboOn : "")}
                    title="点击后按下新的组合键, Esc 取消"
                    onClick={() => {
                      setCapturing(action.id);
                      setPreview("");
                    }}
                  >
                    {key}
                  </button>
                  <PillButton width={100} disabled={!custom} onClick={() => store.resetShortcutKey(action.id)}>
                    恢复默认
                  </PillButton>
                </div>
              );
            })}
            <p className={settings.note}>
              输入框获得焦点或正在录制按键时, 全局快捷键不响应; 键位避开了浏览器保留组合.
            </p>
          </div>
        ) : null}

        {tab === "about" ? (
          <div className={settings.section}>
            <span className={settings.aboutName}>{appInfo.name}</span>
            <span className={settings.aboutMeta}>版本 {appInfo.version}</span>
            <span className={settings.aboutMeta}>
              作者{" "}
              <a className={settings.link} href={authorInfo.url} target="_blank" rel="noreferrer">
                {authorInfo.name}
              </a>
            </span>
            <p className={settings.aboutDesc}>
              泣水音乐的网页版在线播放器: 曲库来自在线清单, 播放, 喜欢, 最近播放, 播放队列与歌词全部在浏览器本地完成,
              不登录, 不上报, 只把偏好与缓存留在浏览器里.
            </p>

            <span className={settings.label}>本项目</span>
            <p className={settings.note}>
              源码与许可见
              <a className={settings.link} href={appInfo.repo} target="_blank" rel="noreferrer"> GitHub 仓库</a>
              ; 许可全文与版权声明见仓库中的
              <a className={settings.link} href={appInfo.repo + "/blob/main/LICENSE"} target="_blank" rel="noreferrer"> LICENSE</a>
              与
              <a className={settings.link} href={appInfo.repo + "/blob/main/COPYRIGHT"} target="_blank" rel="noreferrer"> COPYRIGHT</a>
              .
            </p>

            <span className={settings.label}>运行时依赖</span>
            <div className={settings.depList}>
              {THIRD_PARTY.map((one) => (
                <div key={one.name} className={settings.depRow}>
                  <span className={settings.depName}>{one.name}</span>
                  <span className={settings.depLicense}>{one.license}</span>
                  <a className={settings.link} href={one.url} target="_blank" rel="noreferrer">
                    {one.url}
                  </a>
                </div>
              ))}
            </div>
            <p className={settings.note}>依赖均为 MIT 许可, 全文见各自仓库, 本站不再随包分发许可文本.</p>

            <span className={settings.label}>在线曲库与本地缓存</span>
            <p className={settings.note}>
              当前曲目 {online.rows.length} 首, 覆盖 {online.metaGroups.reduce((n, g) => n + g.roots.length, 0)} 个数据根;
              封面缓存 {online.coverStats().count} 张 / {fileSize2text(online.coverStats().bytes)},
              歌词缓存 {online.lyricsStats().count} 份 / {fileSize2text(online.lyricsStats().bytes)}.
              缓存命中时直接复用, 超出预算按最久未用淘汰.
            </p>

            <div className={settings.authorFoot}>{appInfo.name} · {authorInfo.name}</div>
          </div>
        ) : null}
        </div>
        <ScrollBar targetRef={scrollRef} deps={[tab]} />
      </div>
    </div>
  );
}