/* 应用状态枢纽: 页面路由, 界面偏好, 在线曲库列表, 播放队列与播放状态, 加载进度;
 * 组件只读状态并调用动作, 跨模块数据经这里中转 */

import { design } from "./design";
import { presetById, defaultThemeId, themeVars } from "./theme";
import { searchItems } from "./search";
import { online, isOnlineKey, singersText } from "./online";
import { readJson, writeJson, STORAGE_KEYS } from "./storage";
import { idbGet, idbSet, idbDelete } from "./idb";
import { initAudio, loadAudio, playAudio, pauseAudio, stopAudio, seekAudio, setAudioVolume, audioPositionMs, audioHasSource } from "./audio";
import { userServiceSingleton } from "./user";
import type {
  Entry,
  LoadingState,
  OnlineRow,
  PageId,
  PlayMode,
  RouteId,
  SettingsTab,
  SortKey,
  UiState
} from "./types";

export type { SettingsTab } from "./types";

export interface SortState {
  key: SortKey;
  asc: boolean;
  step: number;
}

export interface AppState {
  ui: UiState;
  liked: string[];
  recent: string[];
  queue: Entry[];
  currentKey: string;
  playMode: PlayMode;
  positionMs: number;
  durationMs: number;
  volume: number;
  lastVolume: number;
  playing: boolean;
  page: PageId;
  history: PageId[];
  future: PageId[];
  result: { keyword: string; list: Entry[]; origin: PageId } | null;
  /* 搜索结果回跳的定位请求: 由来源页的列表消费后清空 */
  locate: { listId: string; key: string } | null;
  selected: Record<string, string>;
  checked: string[];
  batch: Record<string, boolean>;
  sort: Record<string, SortState>;
  loading: LoadingState;
  toast: { text: string; id: number } | null;
  homeSort: number;
  settingsTab: SettingsTab;
  onlineRev: number;
  userRev: number;
}

const ROUTE_KEYS: RouteId[] = ["home", "likedlist", "recentlist", "settings", "theme", "profile"];

/* 播放状态快照: 队列与播放顺序来自 IndexedDB, at 用于与断点小记录比新旧 */
interface PlaybackSnapshot {
  queue: Entry[];
  currentKey: string;
  playMode: PlayMode;
  positionMs: number;
  volume: number;
  lastVolume: number;
  at: number;
  raw: unknown;
}

/* 断点小记录: 只记当前曲目与位置, 体量小, 同步写 localStorage */
interface PlayheadSnapshot {
  key: string;
  positionMs: number;
  at: number;
}

/* 旧版本与被改坏的数据都收敛成 null: 形状不对就当作没有存过 */
function normalizePlayback(raw: unknown): PlaybackSnapshot | null {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const one = raw as Record<string, unknown>;
  const queue = Array.isArray(one.queue)
    ? (one.queue as unknown[]).map(normalizeEntry).filter((item): item is Entry => item !== null)
    : [];
  const mode = Number(one.playMode);
  const playMode: PlayMode = mode === 0 || mode === 2 || mode === 3 ? mode : 1;
  return {
    queue,
    currentKey: typeof one.currentKey === "string" ? one.currentKey : "",
    playMode,
    positionMs: Number.isFinite(Number(one.positionMs)) ? Math.max(0, Math.round(Number(one.positionMs))) : 0,
    volume: clamp(Math.round(Number(one.volume ?? 100)) || 0, 0, 100),
    lastVolume: clamp(Math.round(Number(one.lastVolume ?? 100)) || 100, 1, 100),
    at: Number.isFinite(Number(one.at)) ? Number(one.at) : 0,
    raw
  };
}

/* JSON 序列化失败(循环引用等)时返回 null, 调用方跳过这次写盘 */
function safeStringify(value: unknown): string | null {
  try {
    return JSON.stringify(value);
  } catch {
    return null;
  }
}

function normalizePlayhead(raw: unknown): PlayheadSnapshot | null {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const one = raw as Record<string, unknown>;
  if (typeof one.key !== "string" || !Number.isFinite(Number(one.positionMs))) {
    return null;
  }
  return {
    key: one.key,
    positionMs: Math.max(0, Math.round(Number(one.positionMs))),
    at: Number.isFinite(Number(one.at)) ? Number(one.at) : 0
  };
}

/* 播放中进度落盘的间隔: 对齐桌面播放栏每 5 秒上报一次的做法;
 * design.ts 由界面层维护, 该间隔只是 store 的内部持久化策略, 故以私有常量留在此处 */
const PROGRESS_PERSIST_MS = 5000;
/* 队列与播放状态的落点: 体量会随曲目数增长, 放进 IndexedDB;
 * localStorage 只留断点这类小体量索引数据(crumb), 与偏好/喜欢/最近一起 */
const PLAYBACK_IDB_KEY = "playback";
/* 断点小记录: 同步写入, 页面被直接关掉时也能记住听到哪 */
const PLAYHEAD_KEY = "cm.playhead";

function defaultUi(): UiState {
  return {
    sidebarSpread: true,
    page: "home",
    themeId: defaultThemeId,
    settingsTab: "lyrics",
    lyricsEnhanced: true,
    lyricsFont: "",
    lyricsFontSize: design.lyricsFontSizeDefault,
    lyricsColor: "",
    lyricsAnchor: 1 / 3,
    shortcuts: { ...design.shortcutKeys }
  };
}

export function defaultState(): AppState {
  return {
    ui: defaultUi(),
    liked: [],
    recent: [],
    queue: [],
    currentKey: "",
    playMode: 1,
    positionMs: 0,
    durationMs: 0,
    volume: 100,
    lastVolume: 100,
    playing: false,
    page: "home",
    history: [],
    future: [],
    result: null,
    locate: null,
    selected: {},
    checked: [],
    batch: {},
    sort: {},
    loading: { using: false, value: 0, tip: "", owner: "" },
    toast: null,
    homeSort: 1,
    settingsTab: "lyrics",
    onlineRev: 0,
    userRev: 0
  };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function normalizeEntry(raw: unknown): Entry | null {
  if (raw === null || typeof raw !== "object") {
    return null;
  }
  const one = raw as Record<string, unknown>;
  if (typeof one.key !== "string" || one.key === "" || !isOnlineKey(one.key)) {
    return null;
  }
  return {
    key: one.key,
    songname: String(one.songname ?? ""),
    singer: String(one.singer ?? ""),
    online: true,
    onlineId: String(one.onlineId ?? one.key),
    coverName: String(one.coverName ?? ""),
    lyricsName: String(one.lyricsName ?? ""),
    duration: Number(one.duration) || 0,
    liked: false,
    checked: false
  };
}

function shuffle<T>(list: T[]): T[] {
  const res = list.slice();
  for (let i = res.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [res[i], res[j]] = [res[j], res[i]];
  }
  return res;
}

export class AppStore {
  state: AppState;
  private listeners = new Set<() => void>();
  private saveTimer: number | null = null;
  private mediaReady = false;
  private candidates: string[] = [];
  private candidateIndex = 0;
  private restoring = false;
  private progressTimer: number | null = null;
  /* 各存储键上次写入的文本: 用来跳过内容没变的重复写盘 */
  private persisted = new Map<string, string>();
  /* 上一次写进 IndexedDB 的播放状态正文: 位置每秒都在变, 只在真正变化时写 */
  private persistedPlayback: string | null = null;
  /* 队列是否已从 IndexedDB 装载完: 装载前禁止回写, 否则会把已有队列覆盖成空 */
  private queueLoaded = false;
  /* 用户把进度拖到末尾而停在末尾: 这一次的 ended 不再推进队列 */
  private parkedAtEnd = false;
  private loadingTimer: number | null = null;
  private toastTimer: number | null = null;
  private catalogTimer: number | null = null;
  private listenTimer: number | null = null;

  constructor() {
    this.state = defaultState();
    if (typeof window !== "undefined") {
      this.bindFlushHooks();
      this.hydrate();
    }
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  getSnapshot = (): AppState => this.state;

  private patch(part: Partial<AppState>): void {
    this.state = { ...this.state, ...part };
    this.emit();
  }

  private emit(): void {
    for (const fn of this.listeners) {
      fn();
    }
  }

  private bumpOnline(): void {
    this.patch({ onlineRev: this.state.onlineRev + 1 });
  }

  private hydrate(): void {
    const savedUiRaw = readJson<unknown>(STORAGE_KEYS.ui, {});
    const savedUi: Partial<UiState> =
      savedUiRaw !== null && typeof savedUiRaw === "object" && !Array.isArray(savedUiRaw)
        ? (savedUiRaw as Partial<UiState>)
        : {};
    const ui: UiState = { ...defaultUi(), ...savedUi };
    if (presetById(ui.themeId) === null) {
      ui.themeId = defaultThemeId;
    }
    if (!ROUTE_KEYS.includes(ui.page)) {
      ui.page = "home";
    }
    /* 数字字段被写坏时会变 NaN: clamp 之后仍要保证是有限数, 否则字号一路传成 NaN */
    const fontSize = Number(ui.lyricsFontSize);
    ui.lyricsFontSize = clamp(
      Number.isFinite(fontSize) ? Math.round(fontSize) : design.lyricsFontSizeDefault,
      design.lyricsFontSizeMin,
      design.lyricsFontSizeMax
    );
    ui.lyricsAnchor = ui.lyricsAnchor > 0 && ui.lyricsAnchor < 1 ? ui.lyricsAnchor : 1 / 3;
    /* 键位表必须是对象: 被写成字符串时展开会得到一堆单字符键 */
    const savedKeys = ui.shortcuts;
    ui.shortcuts = {
      ...design.shortcutKeys,
      ...(savedKeys !== null && typeof savedKeys === "object" && !Array.isArray(savedKeys) ? savedKeys : {})
    };
    /* 设置分类是小体量的界面偏好: 落在 ui 里, 刷新后仍停在原分类 */
    if (ui.settingsTab !== "lyrics" && ui.settingsTab !== "keys" && ui.settingsTab !== "about") {
      ui.settingsTab = "lyrics";
    }

    /* 旧版本或被外部改坏的数据可能是对象或 null: 一律按空表处理, 不能让整站起不来 */
    const likedRaw = readJson<unknown>(STORAGE_KEYS.liked, []);
    const liked = (Array.isArray(likedRaw) ? likedRaw : []).filter(
      (one): one is string => typeof one === "string" && isOnlineKey(one)
    );
    const recentRaw = readJson<unknown>(STORAGE_KEYS.recent, []);
    const recent = (Array.isArray(recentRaw) ? recentRaw : []).filter(
      (one): one is string => typeof one === "string" && isOnlineKey(one)
    );
    /* 偏好与两张索引表是小体量数据, 同步读; 队列在 IndexedDB 里, 由 loadPlayback 异步补上 */
    this.state = {
      ...this.state,
      ui,
      liked,
      recent,
      page: ui.page,
      /* 设置分类来自界面偏好, 刷新后不停回默认分类 */
      settingsTab: ui.settingsTab
    };

    /* 先接上音频内核, 播放状态随后异步到位, 不阻塞首屏 */
    this.initMedia();
    void this.loadPlayback();
    online.subscribe(() => {
      this.bumpOnline();
      if (online.loadState === 2 && this.state.currentKey !== "" && this.candidates.length === 0 && !this.restoring) {
        void this.restorePlayback();
      }
    });
    userServiceSingleton.subscribe(() => {
      this.patch({ userRev: this.state.userRev + 1 });
      this.syncListenReport();
    });
    online.bootstrap();
    this.applyThemeToDocument();
    if (online.loadState !== 2) {
      this.watchCatalog("在线曲库已就绪");
    }
    this.emit();
  }

  /* 播放状态装载: 队列与播放顺序来自 IndexedDB, 断点来自 localStorage 的小记录;
   * 旧版本把整份队列放在 localStorage, 首次启动时迁移过来并删掉旧键 */
  private async loadPlayback(): Promise<void> {
    let snapshot = normalizePlayback(await idbGet(PLAYBACK_IDB_KEY));
    if (snapshot === null) {
      const legacy = normalizePlayback(readJson<unknown>(STORAGE_KEYS.play, null));
      if (legacy !== null) {
        snapshot = legacy;
        /* 迁移成功才删旧键: 写不进 IndexedDB 时继续用 localStorage 兜底 */
        if ((await idbSet(PLAYBACK_IDB_KEY, legacy.raw)) === true) {
          try {
            window.localStorage.removeItem(STORAGE_KEYS.play);
          } catch {
            /* 删不掉也不影响, 下次启动仍会按同一份迁移, 结果一致 */
          }
        }
      }
    }
    if (snapshot !== null) {
      const { queue } = snapshot;
      let currentKey = snapshot.currentKey;
      let positionMs = snapshot.positionMs;
      /* 断点小记录可能比整份队列新(页面被直接关掉时它先落盘), 以新的为准 */
      const head = normalizePlayhead(readJson<unknown>(PLAYHEAD_KEY, null));
      if (head !== null && head.at > snapshot.at && queue.some((one) => one.key === head.key)) {
        currentKey = head.key;
        positionMs = head.positionMs;
      }
      this.state = {
        ...this.state,
        queue,
        currentKey: queue.some((one) => one.key === currentKey) ? currentKey : "",
        playMode: snapshot.playMode,
        positionMs,
        volume: snapshot.volume,
        lastVolume: snapshot.lastVolume,
        durationMs: (queue.find((one) => one.key === currentKey)?.duration ?? 0) * 1000
      };
    }
    this.queueLoaded = true;
    this.emit();
    /* 队列到位才可能恢复断点: 曲库已就绪时直接接上音频源 */
    if (this.state.currentKey !== "" && online.loadState === 2 && this.candidates.length === 0 && !this.restoring) {
      void this.restorePlayback();
    }
  }

  /* 主题变量同时挂到根元素, 页面外的滚动区域也跟随主题底色 */
  private applyThemeToDocument(): void {
    if (typeof document === "undefined") {
      return;
    }
    document.documentElement.dataset.theme = this.state.ui.themeId;
    const vars = themeVars(this.state.ui.themeId);
    for (const [key, value] of Object.entries(vars)) {
      document.documentElement.style.setProperty(key, value);
    }
  }

  private initMedia(): void {
    if (this.mediaReady) {
      return;
    }
    this.mediaReady = true;
    initAudio({
      onTime: (positionMs, durationMs) => {
        if (this.restoring) {
          /* 恢复流程只接受有效位置, 避免加载初期的 0 覆盖待恢复的断点 */
          if (positionMs > 0) {
            this.state.positionMs = positionMs;
          }
          return;
        }
        /* 位置按一秒左右的粒度入状态, 界面平滑由播放栏与歌词页自行读音频位置 */
        const durationChanged = durationMs > 0 && Math.abs(durationMs - this.state.durationMs) > 500;
        if (!durationChanged && Math.abs(positionMs - this.state.positionMs) < 900) {
          return;
        }
        this.state = {
          ...this.state,
          positionMs,
          durationMs: durationMs > 0 ? durationMs : this.state.durationMs
        };
        this.emit();
      },
      onPlaying: (playing) => this.handlePlaying(playing),
      onEnded: () => this.handleEnded(),
      onError: () => this.handlePlayError()
    });
    setAudioVolume(this.state.volume);
    if (this.state.currentKey !== "") {
      void this.restorePlayback();
    }
  }

  private persistSoon(): void {
    if (typeof window === "undefined") {
      return;
    }
    if (this.saveTimer !== null) {
      window.clearTimeout(this.saveTimer);
    }
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = null;
      this.persistNow();
    }, 250);
  }

  /* 落盘: 只写内容真的变了的键. 播放中每 5 秒都会调用, 全量重写没有必要 */
  persistNow(): void {
    this.persistKey("ui", this.state.ui);
    this.persistKey("liked", this.state.liked);
    this.persistKey("recent", this.state.recent);
    this.persistPlayback();
  }

  /* 播放状态的落点分工: 队列体量随曲目数增长, 写 IndexedDB;
   * 断点只有几十字节, 同步写 localStorage, 页面被直接关掉时也不丢 */
  private persistPlayback(): void {
    /* 队列还没装载完就写会把已有队列清空, 必须等 loadPlayback 结束 */
    if (!this.queueLoaded) {
      return;
    }
    const head: PlayheadSnapshot = {
      key: this.state.currentKey,
      positionMs: Math.round(this.state.positionMs),
      at: Date.now()
    };
    this.persistKey("playhead", head);

    const body = {
      queue: this.state.queue,
      currentKey: this.state.currentKey,
      playMode: this.state.playMode,
      positionMs: head.positionMs,
      volume: this.state.volume,
      lastVolume: this.state.lastVolume
    };
    const text = safeStringify(body);
    if (text === null || text === this.persistedPlayback) {
      return;
    }
    this.persistedPlayback = text;
    const payload = { ...body, at: head.at };
    void idbSet(PLAYBACK_IDB_KEY, payload).then((ok) => {
      if (ok) {
        return;
      }
      /* IndexedDB 不可用时退回 localStorage, 下次启动仍能读回来 */
      writeJson(STORAGE_KEYS.play, payload);
    });
  }

  private persistKey(key: "ui" | "liked" | "recent" | "playhead", value: unknown): void {
    let text: string;
    try {
      text = JSON.stringify(value);
    } catch {
      return;
    }
    if (this.persisted.get(key) === text) {
      return;
    }
    this.persisted.set(key, text);
    writeJson(STORAGE_KEYS[key], value);
  }

  /* 播放状态切换: 播放中启动定时落盘, 暂停或停下时清掉定时器并立即写一次 */
  private handlePlaying(playing: boolean): void {
    this.patch({ playing });
    if (playing) {
      this.startProgressPersist();
      this.syncListenReport();
      return;
    }
    this.stopProgressPersist();
    this.stopListenReport();
    /* 恢复流程中的暂停不是用户操作, 此时位置尚未回填, 不写盘 */
    if (!this.restoring) {
      this.persistNow();
    }
  }

  private startProgressPersist(): void {
    if (this.progressTimer !== null || typeof window === "undefined") {
      return;
    }
    this.progressTimer = window.setInterval(() => this.progressTick(), PROGRESS_PERSIST_MS);
  }

  private stopProgressPersist(): void {
    if (this.progressTimer === null) {
      return;
    }
    window.clearInterval(this.progressTimer);
    this.progressTimer = null;
  }

  /* 听歌上报: 已登录且播放中时每 10 秒报一段, 与桌面端节拍一致 */
  private syncListenReport(): void {
    if (typeof window === "undefined" || !this.state.playing || !userServiceSingleton.state.loggedIn) {
      this.stopListenReport();
      return;
    }
    if (this.listenTimer !== null) {
      return;
    }
    this.listenTimer = window.setInterval(() => {
      if (!this.state.playing || !userServiceSingleton.state.loggedIn) {
        this.stopListenReport();
        return;
      }
      void userServiceSingleton.reportListenSeconds(10);
    }, 10000);
  }

  private stopListenReport(): void {
    if (this.listenTimer === null) {
      return;
    }
    window.clearInterval(this.listenTimer);
    this.listenTimer = null;
  }

  private progressTick(): void {
    /* 播放已停止时自清, 不让定时器空转 */
    if (!this.state.playing) {
      this.stopProgressPersist();
      return;
    }
    if (this.restoring) {
      return;
    }
    this.persistNow();
  }

  /* 页面隐藏或卸载时立即落盘: 只在 store 内注册, 组件层不参与 */
  private bindFlushHooks(): void {
    if (typeof window === "undefined") {
      return;
    }
    window.addEventListener("pagehide", this.flushNow);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") {
        this.flushNow();
        return;
      }
      /* 回到前台: 补一次曲库轮询, 后台期间是停摆的 */
      online.refreshWhenVisible();
    });
  }

  private flushNow = (): void => {
    /* 恢复流程中位置尚未回填, 写盘会把断点覆盖成 0 */
    if (this.restoring) {
      return;
    }
    this.persistNow();
  };

  /* 条目: 在线条目按清单构造, 曲名与歌手只取清单值 */
  onlineEntryOfRow(row: OnlineRow): Entry | null {
    const id = online.onlineIdOfRow(row);
    if (id === "") {
      return null;
    }
    return {
      key: id,
      songname: typeof row.sn === "string" && row.sn !== "" ? row.sn : online.rowFileName(row),
      singer: singersText(row.sgr),
      online: true,
      onlineId: id,
      coverName: online.coverNameOfRow(row),
      lyricsName: online.lyricsNameOfRow(row),
      duration: typeof row.dur === "number" && row.dur > 0 ? Math.floor(row.dur) : 0,
      liked: this.state.liked.includes(id),
      checked: this.state.checked.includes(id)
    };
  }

  onlineEntryOfKey(key: string): Entry | null {
    const row = online.rowOfId(key);
    if (row !== null) {
      return this.onlineEntryOfRow(row);
    }
    if (!isOnlineKey(key)) {
      return null;
    }
    const name = key.slice(design.onlineKeyTag.length);
    const dot = name.lastIndexOf(".");
    return {
      key,
      songname: dot > 0 ? name.substring(0, dot) : name,
      singer: "未知歌手",
      online: true,
      onlineId: key,
      coverName: online.coverNameOfOnlineKey(key),
      lyricsName: online.lyricsNameOfOnlineKey(key),
      duration: 0,
      liked: this.state.liked.includes(key),
      checked: this.state.checked.includes(key)
    };
  }

  homeEntries(): Entry[] {
    const list: Entry[] = [];
    for (const row of online.rows) {
      const one = this.onlineEntryOfRow(row);
      if (one !== null) {
        list.push(one);
      }
    }
    const step = this.state.homeSort;
    const key: "songname" | "singer" = step === 1 || step === 2 ? "songname" : "singer";
    const asc = step === 1 || step === 3;
    return list.slice().sort((a, b) => {
      const av = a[key];
      const bv = b[key];
      if (av === bv) {
        return 0;
      }
      return av > bv ? (asc ? 1 : -1) : asc ? -1 : 1;
    });
  }

  likedEntries(): Entry[] {
    return this.state.liked
      .map((key) => this.onlineEntryOfKey(key))
      .filter((one): one is Entry => one !== null);
  }

  recentEntries(): Entry[] {
    return this.state.recent
      .map((key) => this.onlineEntryOfKey(key))
      .filter((one): one is Entry => one !== null);
  }

  entriesFor(page: PageId): Entry[] {
    if (page === "home") {
      return this.sorted("home", this.homeEntries());
    }
    if (page === "likedlist") {
      return this.sorted("likedlist", this.likedEntries());
    }
    if (page === "recentlist") {
      return this.sorted("recentlist", this.recentEntries());
    }
    if (page === "result") {
      return this.state.result?.list ?? [];
    }
    return [];
  }

  sortOf(id: string): SortState {
    return this.state.sort[id] ?? { key: "", asc: true, step: -1 };
  }

  sorted(id: string, list: Entry[]): Entry[] {
    const s = this.sortOf(id);
    if (s.key === "") {
      return list;
    }
    const key = s.key;
    const asc = s.asc;
    return list.slice().sort((a, b) => {
      const av = key === "songname" ? a.songname : key === "singer" ? a.singer : a.duration;
      const bv = key === "songname" ? b.songname : key === "singer" ? b.singer : b.duration;
      if (av === bv) {
        return 0;
      }
      const cmp = av > bv ? 1 : -1;
      return asc ? cmp : -cmp;
    });
  }

  setSort(id: string, key: SortKey): void {
    const cur = this.sortOf(id);
    const next: SortState = cur.key === key ? { ...cur, asc: !cur.asc } : { key, asc: true, step: cur.step };
    this.patch({ sort: { ...this.state.sort, [id]: next } });
  }

  cycleNameSort(id: string): void {
    const cur = this.sortOf(id);
    const step = (cur.step + 1) % 4;
    const key: SortKey = step < 2 ? "songname" : "singer";
    const next: SortState = { key, asc: step === 0 || step === 2, step };
    this.patch({ sort: { ...this.state.sort, [id]: next } });
  }

  /* 界面偏好 */
  setSidebar(spread: boolean): void {
    this.patch({ ui: { ...this.state.ui, sidebarSpread: spread } });
    this.persistSoon();
  }

  setTheme(id: string): void {
    if (presetById(id) === null) {
      return;
    }
    this.patch({ ui: { ...this.state.ui, themeId: id } });
    this.applyThemeToDocument();
    this.persistSoon();
  }

  setUi(part: Partial<UiState>): void {
    this.patch({ ui: { ...this.state.ui, ...part } });
    this.persistSoon();
  }

  setLyricsEnhanced(on: boolean): void {
    this.setUi({ lyricsEnhanced: on });
  }

  setLyricsFontSize(size: number): void {
    this.setUi({ lyricsFontSize: clamp(Math.round(size), design.lyricsFontSizeMin, design.lyricsFontSizeMax) });
  }

  setLyricsColor(color: string): void {
    this.setUi({ lyricsColor: color });
  }

  setLyricsAnchor(ratio: number): void {
    if (ratio <= 0 || ratio >= 1) {
      return;
    }
    this.setUi({ lyricsAnchor: ratio });
  }

  shortcutKeyOf(action: string): string {
    return this.state.ui.shortcuts[action] ?? design.shortcutKeys[action] ?? "";
  }

  shortcutIsCustom(action: string): boolean {
    return this.shortcutKeyOf(action) !== (design.shortcutKeys[action] ?? "");
  }

  setShortcutKey(action: string, sequence: string): boolean {
    for (const [id, seq] of Object.entries(this.state.ui.shortcuts)) {
      if (id !== action && seq === sequence) {
        return false;
      }
    }
    this.setUi({ shortcuts: { ...this.state.ui.shortcuts, [action]: sequence } });
    return true;
  }

  /* 恢复默认键位: 与手动改键同一口径做冲突检测, 默认键已被别的动作占用时拒绝并返回 false */
  resetShortcutKey(action: string): boolean {
    const fallback = design.shortcutKeys[action];
    if (fallback === undefined) {
      return false;
    }
    for (const [id, seq] of Object.entries(this.state.ui.shortcuts)) {
      if (id !== action && seq === fallback) {
        this.showToast("默认键位已被占用");
        return false;
      }
    }
    this.setUi({ shortcuts: { ...this.state.ui.shortcuts, [action]: fallback } });
    return true;
  }

  /* 全部动作恢复默认: 设计默认值之间本身不冲突, 直接整表替换 */
  resetAllShortcuts(): void {
    this.setUi({ shortcuts: { ...design.shortcutKeys } });
  }

  /* 是否存在自定义过的键位: 设置页据此决定"全部恢复"是否可点 */
  shortcutAnyCustom(): boolean {
    return this.state.ui.shortcuts !== undefined
      && Object.entries(this.state.ui.shortcuts).some(
        ([id, seq]) => seq !== (design.shortcutKeys[id] ?? "")
      );
  }

  setSettingsTab(tab: SettingsTab): void {
    /* 同时写进界面偏好, 刷新后仍停在原分类 */
    this.setUi({ settingsTab: tab });
    this.patch({ settingsTab: tab });
  }

  setHomeSort(step: number): void {
    this.patch({ homeSort: step });
  }

  cycleHomeSort(): void {
    this.patch({ homeSort: (this.state.homeSort % 4) + 1 });
  }

  /* 路由 */
  jump(page: PageId): void {
    if (this.state.page === page) {
      return;
    }
    this.patch({
      history: [...this.state.history, this.state.page],
      future: [],
      page,
      locate: null,
      selected: {},
      batch: {},
      checked: []
    });
    if (ROUTE_KEYS.includes(page as RouteId)) {
      this.setUi({ page: page as RouteId });
    }
  }

  back(): void {
    const history = this.state.history;
    if (history.length === 0) {
      return;
    }
    const target = history[history.length - 1];
    this.patch({
      history: history.slice(0, -1),
      future: [this.state.page, ...this.state.future],
      page: target,
      locate: null,
      selected: {},
      batch: {},
      checked: []
    });
    if (ROUTE_KEYS.includes(target as RouteId)) {
      this.setUi({ page: target as RouteId });
    }
  }

  forward(): void {
    const future = this.state.future;
    if (future.length === 0) {
      return;
    }
    const target = future[0];
    this.patch({
      future: future.slice(1),
      history: [...this.state.history, this.state.page],
      page: target,
      locate: null,
      selected: {},
      batch: {},
      checked: []
    });
    if (ROUTE_KEYS.includes(target as RouteId)) {
      this.setUi({ page: target as RouteId });
    }
  }

  /* 刷新当前页: 曲库拉取是全站唯一的数据源, 任何页面点刷新都走它;
   * 拉取是幂等方法, 在途时 refreshCatalog 自己会提示已有拉取在途 */
  refreshPage(): void {
    if (this.state.page === "result") {
      /* 结果页只重跑一次当前关键字的检索, 不重新拉曲库 */
      const result = this.state.result;
      if (result !== null) {
        this.search(result.keyword);
      }
      return;
    }
    this.refreshCatalog();
  }

  select(listId: string, key: string): void {
    this.patch({ selected: { ...this.state.selected, [listId]: key } });
  }

  selectionOf(listId: string): string {
    return this.state.selected[listId] ?? "";
  }

  requestLocate(listId: string, key: string): void {
    this.patch({ locate: { listId, key } });
  }

  clearLocate(): void {
    if (this.state.locate !== null) {
      this.patch({ locate: null });
    }
  }

  setBatch(listId: string, on: boolean): void {
    this.patch({
      batch: { ...this.state.batch, [listId]: on },
      checked: on ? this.state.checked : [],
      selected: on ? {} : this.state.selected
    });
  }

  batchOf(listId: string): boolean {
    return this.state.batch[listId] === true;
  }

  toggleChecked(key: string): void {
    const checked = this.state.checked.includes(key)
      ? this.state.checked.filter((one) => one !== key)
      : [...this.state.checked, key];
    this.patch({ checked });
  }

  setAllChecked(entries: Entry[], on: boolean): void {
    this.patch({ checked: on ? entries.map((one) => one.key) : [] });
  }

  checkedEntries(entries: Entry[]): Entry[] {
    return entries.filter((one) => this.state.checked.includes(one.key));
  }

  isAllChecked(entries: Entry[]): boolean {
    return entries.length > 0 && entries.every((one) => this.state.checked.includes(one.key));
  }

  /* 喜欢与最近播放: 状态只存浏览器本地 */
  toggleLiked(key: string): void {
    if (key === "") {
      return;
    }
    const liked = this.state.liked.includes(key)
      ? this.state.liked.filter((one) => one !== key)
      : [key, ...this.state.liked];
    this.patch({ liked });
    this.persistSoon();
  }

  removeLiked(keys: string[]): void {
    if (keys.length === 0) {
      return;
    }
    const set = new Set(keys);
    this.patch({ liked: this.state.liked.filter((one) => !set.has(one)) });
    this.persistSoon();
  }

  recordRecent(key: string): void {
    if (key === "") {
      return;
    }
    const rest = this.state.recent.filter((one) => one !== key);
    const recent = [key, ...rest].slice(0, design.recentListSize);
    this.patch({ recent });
    this.persistSoon();
  }

  removeRecent(keys: string[]): void {
    if (keys.length === 0) {
      return;
    }
    const set = new Set(keys);
    this.patch({ recent: this.state.recent.filter((one) => !set.has(one)) });
    this.persistSoon();
  }

  /* 播放 */
  playRow(entry: Entry, list: Entry[]): void {
    if (this.state.queue.length === 0) {
      void this.playAll(list, entry.key);
      return;
    }
    void this.playEntry(entry);
  }

  async playAll(list: Entry[], startKey?: string): Promise<boolean> {
    if (list.length === 0) {
      return false;
    }
    let queue = list.map((one) => ({ ...one }));
    if (this.state.playMode === 0) {
      queue = shuffle(queue);
    }
    const start = startKey ?? queue[0].key;
    const idx = Math.max(0, queue.findIndex((one) => one.key === start));
    this.patch({ queue });
    return this.playEntry(queue[idx]);
  }

  async playEntry(entry: Entry): Promise<boolean> {
    const urls = online.mediaUrlCandidates(entry.onlineId);
    if (urls.length === 0) {
      this.showToast("曲库尚未就绪: " + entry.songname);
      return false;
    }
    this.candidates = urls;
    this.candidateIndex = 0;
    if (!this.state.queue.some((one) => one.key === entry.key)) {
      this.patch({ queue: this.insertAfterCurrent(this.state.queue.slice(), entry) });
    }
    this.patch({
      currentKey: entry.key,
      positionMs: 0,
      durationMs: entry.duration > 0 ? entry.duration * 1000 : 0
    });
    /* 换到新的一首: 上一首停在末尾的标记不再适用 */
    this.parkedAtEnd = false;
    loadAudio(urls[0], 0);
    playAudio();
    this.recordRecent(entry.key);
    this.persistSoon();
    return true;
  }

  private insertAfterCurrent(queue: Entry[], entry: Entry): Entry[] {
    const without = queue.filter((one) => one.key !== entry.key);
    const cur = without.findIndex((one) => one.key === this.state.currentKey);
    if (cur < 0) {
      return [...without, entry];
    }
    const next = without.slice();
    next.splice(cur + 1, 0, entry);
    return next;
  }

  /* 下一首播放: 常规播放器里对正在播放的那一首点它不会有任何变化,
   * 这里直接忽略; 其余曲目仍是去重后插到当前项之后 */
  insertNext(entry: Entry): void {
    if (entry.key === this.state.currentKey) {
      return;
    }
    this.patch({ queue: this.insertAfterCurrent(this.state.queue, entry) });
    this.persistSoon();
  }

  insertNextMany(list: Entry[]): void {
    const pending = list.filter((one) => one.key !== this.state.currentKey);
    if (pending.length === 0) {
      return;
    }
    let queue = this.state.queue.slice();
    for (const one of pending) {
      const without = queue.filter((item) => item.key !== one.key);
      const cur = without.findIndex((item) => item.key === this.state.currentKey);
      if (cur < 0) {
        queue = [...without, one];
      } else {
        const next = without.slice();
        next.splice(cur + 1, 0, one);
        queue = next;
      }
    }
    this.patch({ queue });
    this.persistSoon();
  }

  removeFromQueue(key: string): void {
    if (key === this.state.currentKey) {
      return;
    }
    this.patch({ queue: this.state.queue.filter((one) => one.key !== key) });
    this.persistSoon();
  }

  clearQueue(): void {
    this.patch({ queue: this.state.queue.filter((one) => one.key === this.state.currentKey) });
    this.persistSoon();
  }

  currentEntry(): Entry | null {
    return this.state.queue.find((one) => one.key === this.state.currentKey) ?? null;
  }

  setPlayMode(mode: PlayMode): void {
    if (mode === 0) {
      this.patch({ playMode: mode, queue: shuffle(this.state.queue).map((one) => ({ ...one })) });
    } else {
      this.patch({ playMode: mode });
    }
    this.persistSoon();
  }

  togglePlay(): void {
    if (this.state.currentKey === "") {
      const first = this.state.queue[0] ?? null;
      if (first !== null) {
        void this.playEntry(first);
      }
      return;
    }
    if (this.state.playing) {
      pauseAudio();
      this.patch({ playing: false });
      this.persistSoon();
    } else {
      if (this.candidates.length === 0 || !audioHasSource()) {
        const entry = this.currentEntry();
        if (entry !== null) {
          void this.playEntry(entry);
          return;
        }
      }
      if (Math.abs(audioPositionMs() - this.state.positionMs) > 500) {
        seekAudio(this.state.positionMs);
      }
      /* 停在末尾后再按播放: 这是一次新的播放, 不再丢弃 ended */
      this.parkedAtEnd = false;
      playAudio();
    }
  }

  stop(): void {
    stopAudio();
    this.stopProgressPersist();
    this.patch({ playing: false, positionMs: 0 });
    this.persistSoon();
  }

  seek(ms: number): void {
    this.seekAndKeep(ms);
  }

  /* 拖到末尾: 停在末尾而不是接着播下一首.
   * 先暂停再定位, 暂停态不会触发 ended, 也就不会推进队列;
   * parkedAtEnd 是兜底: 浏览器若仍补发 ended, 由 handleEnded 丢弃这一次 */
  seekToEnd(): void {
    const duration = this.state.durationMs;
    pauseAudio();
    if (duration > 0) {
      seekAudio(duration);
    }
    this.parkedAtEnd = true;
    this.patch({ playing: false, positionMs: duration > 0 ? duration : this.state.positionMs });
    this.persistSoon();
  }

  private seekAndKeep(ms: number): void {
    seekAudio(ms);
    this.patch({ positionMs: ms });
    /* 拖动后立刻关闭页面也要记住新位置, 节流写盘与播放中的定时落盘互补 */
    this.persistSoon();
  }

  setVolume(volume: number): void {
    const v = clamp(Math.round(volume), 0, 100);
    setAudioVolume(v);
    this.patch({ volume: v, lastVolume: v > 0 ? v : this.state.lastVolume });
    this.persistSoon();
  }

  toggleMute(): void {
    if (this.state.volume === 0) {
      this.setVolume(this.state.lastVolume > 0 ? this.state.lastVolume : 100);
    } else {
      setAudioVolume(0);
      this.patch({ volume: 0, lastVolume: this.state.volume });
      this.persistSoon();
    }
  }

  changeVolume(delta: number): void {
    this.setVolume(this.state.volume + delta);
  }

  playNext(auto = false): boolean {
    const queue = this.state.queue;
    if (queue.length === 0) {
      return false;
    }
    const idx = queue.findIndex((one) => one.key === this.state.currentKey);
    if (idx < 0) {
      void this.playEntry(queue[0]);
      return true;
    }
    if (idx + 1 < queue.length) {
      void this.playEntry(queue[idx + 1]);
      return true;
    }
    if (this.state.playMode === 1) {
      if (auto) {
        this.stop();
      }
      return false;
    }
    void this.playEntry(queue[0]);
    return true;
  }

  playPrev(): boolean {
    const queue = this.state.queue;
    if (queue.length === 0) {
      return false;
    }
    const idx = queue.findIndex((one) => one.key === this.state.currentKey);
    if (idx < 0) {
      void this.playEntry(queue[0]);
      return true;
    }
    if (idx - 1 >= 0) {
      void this.playEntry(queue[idx - 1]);
      return true;
    }
    if (this.state.playMode === 1) {
      return false;
    }
    void this.playEntry(queue[queue.length - 1]);
    return true;
  }

  private handleEnded(): void {
    /* 拖到末尾后停住的那一次结束不再推进; 正常播完继续按播放顺序走 */
    if (this.parkedAtEnd) {
      this.parkedAtEnd = false;
      return;
    }
    if (this.state.playMode === 2) {
      seekAudio(0);
      playAudio();
      return;
    }
    const queue = this.state.queue;
    const idx = queue.findIndex((one) => one.key === this.state.currentKey);
    if (idx >= 0 && idx + 1 < queue.length) {
      void this.playEntry(queue[idx + 1]);
      return;
    }
    if (this.state.playMode === 1) {
      this.stop();
      return;
    }
    if (this.state.playMode === 0) {
      this.patch({ queue: shuffle(queue).map((one) => ({ ...one })) });
    }
    if (queue.length > 0) {
      void this.playEntry(this.state.queue[0]);
    }
  }

  /* 播放失败: 依次换数据根, 候选用尽后提示并停下 */
  private handlePlayError(): void {
    if (this.candidateIndex + 1 < this.candidates.length) {
      online.markMediaDead(this.candidates[this.candidateIndex]);
      this.candidateIndex += 1;
      loadAudio(this.candidates[this.candidateIndex], this.state.positionMs);
      if (!this.restoring) {
        playAudio();
      }
      return;
    }
    const entry = this.currentEntry();
    if (this.candidates.length > 0) {
      online.markMediaDead(this.candidates[this.candidateIndex]);
    }
    this.stopProgressPersist();
    this.patch({ playing: false });
    this.showToast("播放失败: " + (entry?.songname ?? ""));
  }

  /* 断点恢复: 只还原现场, 不代替用户按下播放 */
  private async restorePlayback(): Promise<void> {
    const entry = this.currentEntry();
    if (entry === null) {
      this.patch({ currentKey: "" });
      return;
    }
    const urls = online.mediaUrlCandidates(entry.onlineId);
    if (urls.length === 0) {
      return;
    }
    this.candidates = urls;
    this.candidateIndex = 0;
    this.restoring = true;
    loadAudio(urls[0], this.state.positionMs);
    window.setTimeout(() => {
      this.restoring = false;
      if (!this.state.playing) {
        pauseAudio();
      }
    }, 800);
    this.patch({ playing: false });
  }

  /* 搜索: 结果页只由搜索进入, 不写界面状态 */
  search(keyword: string): boolean {
    const kw = String(keyword ?? "").trim();
    if (kw === "") {
      this.showToast("搜索关键字为空");
      return false;
    }
    const origin = this.state.page === "result" ? this.state.result?.origin ?? "home" : this.state.page;
    /* 设置页与主题页没有自己的曲目列表, 检索范围退到首页曲库;
     * origin 仍记真实来源页, 结果页回跳不受影响 */
    const scope: PageId = origin === "settings" || origin === "theme" ? "home" : origin;
    const list = this.entriesFor(scope);
    const hits = searchItems(
      kw,
      list.map((one) => ({
        songname: one.songname,
        singer: one.singer,
        path: one.key.startsWith(design.onlineKeyTag) ? one.key.slice(design.onlineKeyTag.length) : one.key
      }))
    );
    /* 搜索入参里的路径已去掉在线前缀, 这里按同样的形式回查条目 */
    const byPath = new Map(
      list.map((one) => [
        one.key.startsWith(design.onlineKeyTag) ? one.key.slice(design.onlineKeyTag.length) : one.key,
        one
      ])
    );
    const result = hits.map((one) => byPath.get(one.path)).filter((one): one is Entry => one !== undefined);
    /* 停在结果页再搜不重复入历史栈 */
    const onResult = this.state.page === "result";
    this.patch({
      result: { keyword: kw, list: result, origin },
      history: onResult ? this.state.history : [...this.state.history, this.state.page],
      future: onResult ? this.state.future : [],
      page: "result",
      /* 与页面跳转同一口径: 定位请求与批量勾选都属于上一页, 换页就清掉 */
      locate: null,
      selected: {},
      checked: [],
      batch: {}
    });
    return true;
  }

  /* 在线曲库的拉取与加载条: 手动刷新与首次加载都占用同一条进度反馈 */
  refreshCatalog(): boolean {
    if (online.fetching) {
      this.showToast("已有拉取在途");
      return false;
    }
    if (!online.refreshNow()) {
      return false;
    }
    this.watchCatalog("在线曲库已更新");
    return true;
  }

  private watchCatalog(tip: string): void {
    if (!this.startLoading("catalog", tip)) {
      return;
    }
    if (this.catalogTimer !== null) {
      window.clearInterval(this.catalogTimer);
    }
    let progress = 20;
    this.updateLoading("catalog", progress);
    this.catalogTimer = window.setInterval(() => {
      if (online.fetching) {
        progress = Math.min(90, progress + 6);
        this.updateLoading("catalog", progress);
        return;
      }
      if (this.catalogTimer !== null) {
        window.clearInterval(this.catalogTimer);
        this.catalogTimer = null;
      }
      if (online.lastFetchOk) {
        this.updateLoading("catalog", 100);
      } else {
        this.stopLoading("catalog");
        this.showToast("在线曲库加载失败");
      }
    }, 180);
  }

  /* 加载进度条: 单使用者, 后来者被拒绝 */
  startLoading(owner: string, tip: string): boolean {
    if (this.state.loading.using && this.state.loading.owner !== owner) {
      return false;
    }
    if (this.loadingTimer !== null) {
      window.clearTimeout(this.loadingTimer);
      this.loadingTimer = null;
    }
    this.patch({ loading: { using: true, value: 0, tip, owner } });
    return true;
  }

  updateLoading(owner: string, value: number): void {
    const st = this.state.loading;
    if (!st.using || st.owner !== owner) {
      return;
    }
    const v = clamp(Math.round(value), 0, 100);
    this.patch({ loading: { ...st, value: v } });
    if (v >= 100) {
      this.finishLoading(owner);
    }
  }

  stopLoading(owner: string): void {
    if (this.state.loading.using && this.state.loading.owner === owner) {
      this.patch({ loading: { using: false, value: 0, tip: "", owner: "" } });
    }
  }

  finishLoading(owner: string): void {
    const st = this.state.loading;
    if (!st.using || st.owner !== owner) {
      return;
    }
    this.patch({ loading: { ...st, value: 100 } });
    if (this.loadingTimer !== null) {
      window.clearTimeout(this.loadingTimer);
    }
    this.loadingTimer = window.setTimeout(() => {
      this.loadingTimer = null;
      this.showToast(st.tip);
      if (this.state.loading.owner === owner) {
        this.patch({ loading: { using: false, value: 0, tip: "", owner: "" } });
      }
    }, 300);
  }

  showToast(text: string): void {
    if (text === "") {
      return;
    }
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.patch({ toast: { text, id: Date.now() } });
    this.toastTimer = window.setTimeout(() => {
      this.toastTimer = null;
      this.patch({ toast: null });
    }, 2000);
  }
}

/* 实例只由 composables/useApp 创建: 模块顶层再建一个会重复 hydrate,
 * 重复订阅曲库并各起一套定时器与音频恢复, 两边还会互相覆盖落盘 */
