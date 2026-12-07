/* 设计常量: 尺度, 档位与拉取策略集中在此, 组件不写散值 */

export const design = {
  /* 播放栏曲名最大显示宽度: 超出即循环轮播 */
  playerTitleMaxWidth: 180,
  /* 列表两列占内容宽度的比例: 曲名与歌手 / 时长 */
  listColumnRatios: [0.72, 0.28] as const,
  listHeaderPad: 10,
  songColWidth: 240,
  rowHeight: 60,
  /* 首页推荐卡片: 封面边长与卡片间距 */
  homeCardWidth: 150,
  homeCardSpacing: 18,
  batchIconSize: 15,
  /* 主题页预设卡片 */
  themeCardWidth: 220,
  themeCardHeight: 104,
  themeCardSpacing: 18,
  /* 在线标识前缀: 落盘与列表都以它为键 */
  onlineKeyTag: "online:",
  onlineMetaHedgeMs: 600,
  onlineManifestHedgeMs: 600,
  onlineCoverHedgeMs: 800,
  onlineLyricsHedgeMs: 800,
  onlineSourceTimeoutMs: 3000,
  onlineMetaPollMs: 30000,
  onlineRetryBaseMs: 5000,
  onlineRetryMaxMs: 60000,
  onlineRetryStepMs: 5000,
  /* 封面缓存生命周期: 默认天数与设置页可选档位, 与桌面端 Define.qml 同档;
   * 生命周期在缓存写入那一刻定下, 之后改档位不影响已经缓存的封面 */
  coverCacheTtlDefaultDays: 28,
  coverCacheTtlDayOptions: [1, 7, 28, 30],
  /* 封面并发上限: 卡片与列表行同时请求时, 超出的按优先级排队 */
  coverConcurrency: 6,
  /* 歌词: 字号档位, 逐字窗口, 偏移步长与上下限, 当前行颜色候选与锚定比例候选 */
  lyricsFontSizeDefault: 20,
  lyricsFontSizeMin: 20,
  lyricsFontSizeMax: 40,
  lyricsFontSizeStep: 2,
  lyricsSingerFontScale: 0.75,
  lyricsWordMaxSpanMs: 3000,
  lyricsOffsetStepMs: 100,
  lyricsOffsetMaxMs: 5000,
  lyricsColorOptions: [
    { id: "", label: "跟随主题" },
    { id: "#00cc65", label: "青" },
    { id: "#2f9cf4", label: "蓝" },
    { id: "#e2568a", label: "粉" },
    { id: "#e0a33c", label: "金" },
    { id: "#f0f0f0", label: "白" }
  ],
  lyricsAnchorOptions: [0.25, 1 / 3, 0.5, 0.67],
  /* 歌词页播放条的自动隐藏 */
  playerBarHideDelayMs: 3000,
  playerBarFadeMs: 150,
  playerBarHotPad: 8,
  confirmTimeoutMs: 3000,
  doubleClickGuardMs: 400,
  recentListSize: 200,
  volumeStep: 5,
  /* 全局快捷键: 键位避开浏览器保留组合, 输入框聚焦时整组不响应 */
  shortcutKeys: {
    playPause: "Space",
    prevSong: "Ctrl+Alt+,",
    nextSong: "Ctrl+Alt+.",
    volumeUp: "Ctrl+ArrowUp",
    volumeDown: "Ctrl+ArrowDown"
  } as Record<string, string>,
  shortcutActions: [
    { id: "playPause", label: "播放 / 暂停" },
    { id: "prevSong", label: "上一曲" },
    { id: "nextSong", label: "下一曲" },
    { id: "volumeUp", label: "音量加" },
    { id: "volumeDown", label: "音量减" }
  ]
};

export const authorInfo = {
  name: "JularDepick",
  url: "https://github.com/JularDepick"
};

export const appInfo = {
  name: "泣水音乐",
  version: "0.1.0",
  repo: "https://github.com/JularDepick/Crying-Music"
};