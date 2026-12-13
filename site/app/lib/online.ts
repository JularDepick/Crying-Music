/* 在线曲库: 元信息候选源, 分组解析, 对冲拉取, 来源健康度, 封面与歌词缓存;
 * 浏览器侧用 fetch 与 Cache Storage 承载缓存;
 * 封面请求按优先级排队, 可视区先取, 离开可视区或切页时可撤销排队请求 */

import { design } from "./design";
import type { MetaGroup, OnlineRow, OnlineSpec } from "./types";
import { lyricsTextUsable } from "./lyrics";

/* 元信息候选地址: 在线曲库的唯一入口, 只在这里硬编码 */
export const META_URLS = [
  "https://raw.githubusercontent.com/JularDepick/Crying-Music/online-data/oss/meta.json",
  "https://JularDepick.github.io/Crying-Music/oss/meta.json",
  "https://cdn.jsdelivr.net/gh/JularDepick/Crying-Music@online-data/oss/meta.json"
];

const META_CACHE_KEY = "cm.online.meta";
const MANIFEST_CACHE_KEY = "cm.online.manifest";
const COVER_INDEX_KEY = "cm.online.coverIndex";
const COVER_TTL_KEY = "cm.online.coverTtlDays";
const LYRICS_INDEX_KEY = "cm.online.lyricsIndex";
const LYRICS_BUDGET_BYTES = 4 * 1024 * 1024;
const LYRICS_MAX_ENTRIES = 400;
const SOURCE_COOLDOWN_MS = 45 * 1000;
const MISS_COOLDOWN_MS = 30 * 1000;
/* 增强歌词探测失败后的重试间隔: 只压住短时间内的重复探测, 不是永久放弃 */
const ELRC_PROBE_COOLDOWN_MS = 60 * 1000;

interface Src {
  b: string;
  e: string;
}

/* UTF-8 字节数: 歌词缓存按真实体积计预算, 不能用字符数代替 */
function byteLengthOf(text: string): number {
  let bytes = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      /* 代理对表示一个补充平面字符, 占 4 字节, 跳过低位代理 */
      bytes += 4;
      i += 1;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

export interface CoverMeta {
  bytes: number;
  at: number;
  ttl: number;
}

/* 一份歌词一条索引记录: offsetMs 是手动对齐的偏移, tiers 记录各档正文的字节数 */
export interface LyricsMeta {
  offsetMs: number;
  bytes: number;
  at: number;
  tiers?: Record<string, number>;
}

/* 歌词档位: 与 useLyrics 的 variant 后缀口径一致 */
export type LyricsTier = "lrc" | "elrc";

/* 封面排队优先级: 可视区优先于背景预取 */
export type CoverPriority = "visible" | "idle";

/* 排队中的封面请求: grant 发放并发名额, deny 表示请求被撤销 */
interface CoverWaiter {
  name: string;
  priority: CoverPriority;
  grant: () => void;
  deny: () => void;
}

/* 缓存占用: 索引给出的条数与字节, 加上浏览器配额与已用量, 取不到时为 null */
export interface CacheUsage {
  coverCount: number;
  coverBytes: number;
  lyricsCount: number;
  lyricsBytes: number;
  quota: number | null;
  usage: number | null;
}

function folderOf(value: unknown): string {
  let s = typeof value === "string" ? value.trim() : "";
  while (s.startsWith("/")) {
    s = s.substring(1);
  }
  return s === "" ? "" : s.endsWith("/") ? s : s + "/";
}

function extOf(value: unknown): string {
  const s = typeof value === "string" ? value.trim() : "";
  return s === "" ? "" : s.startsWith(".") ? s : "." + s;
}

function rootsOf(node: Record<string, unknown>): string[] {
  const raw = node["base_url"];
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? [raw] : [];
  const res: string[] = [];
  for (const one of list) {
    if (typeof one !== "string") {
      continue;
    }
    let b = one.trim();
    if (b === "") {
      continue;
    }
    if (!b.endsWith("/")) {
      b += "/";
    }
    if (!res.includes(b)) {
      res.push(b);
    }
  }
  return res;
}

export function parseGroups(meta: unknown): MetaGroup[] {
  const res: MetaGroup[] = [];
  if (!Array.isArray(meta)) {
    return res;
  }
  for (const one of meta) {
    if (one === null || typeof one !== "object") {
      continue;
    }
    const node = one as Record<string, unknown>;
    const roots = rootsOf(node);
    if (roots.length === 0) {
      continue;
    }
    const r = node["resource"] !== null && typeof node["resource"] === "object" ? (node["resource"] as Record<string, string>) : {};
    res.push({ roots, res: r });
  }
  return res;
}

export function parseOss(meta: unknown): OnlineSpec {
  const spec: OnlineSpec = {
    manifest: [],
    fileSrc: [],
    fileExt: "",
    coverSrc: [],
    coverExt: "",
    lrcSrc: [],
    lrcExt: "",
    elrcSrc: [],
    elrcExt: ""
  };
  for (const group of parseGroups(meta)) {
    const r = group.res;
    const manifestFile = typeof r["manifest_file"] === "string" ? r["manifest_file"].trim() : "";
    const fileDir = folderOf(r["file_folder"]);
    const fileExt = extOf(r["file_ext"]);
    const coverDir = folderOf(r["cover_folder"]);
    const coverExt = extOf(r["cover_ext"]);
    const lrcDir = folderOf(r["lyrics_lrc_folder"]);
    const lrcExt = extOf(r["lyrics_lrc_ext"]);
    const elrcDir = folderOf(r["lyrics_elrc_folder"]);
    const elrcExt = extOf(r["lyrics_elrc_ext"]);
    const hasFile = fileDir !== "" && fileExt !== "";
    const hasCover = coverDir !== "" && coverExt !== "";
    const hasLrc = lrcDir !== "" && lrcExt !== "";
    const hasElrc = elrcDir !== "" && elrcExt !== "";
    if (hasFile && spec.fileExt === "") {
      spec.fileExt = fileExt;
    }
    if (hasCover && spec.coverExt === "") {
      spec.coverExt = coverExt;
    }
    if (hasLrc && spec.lrcExt === "") {
      spec.lrcExt = lrcExt;
    }
    if (hasElrc && spec.elrcExt === "") {
      spec.elrcExt = elrcExt;
    }
    for (const root of group.roots) {
      if (manifestFile !== "") {
        spec.manifest.push(root + manifestFile);
      }
      if (hasFile) {
        spec.fileSrc.push({ b: root + fileDir, e: fileExt });
      }
      if (hasCover) {
        spec.coverSrc.push({ b: root + coverDir, e: coverExt });
      }
      if (hasLrc) {
        spec.lrcSrc.push({ b: root + lrcDir, e: lrcExt });
      }
      if (hasElrc) {
        spec.elrcSrc.push({ b: root + elrcDir, e: elrcExt });
      }
    }
  }
  return spec;
}

function specValid(spec: OnlineSpec): boolean {
  return spec.manifest.length > 0 && spec.fileSrc.length > 0;
}

export function isOnlineKey(key: string): boolean {
  return typeof key === "string" && key.startsWith(design.onlineKeyTag);
}

export function onlineNameOf(key: string): string {
  return isOnlineKey(key) ? key.slice(design.onlineKeyTag.length) : key;
}

export function sanitizeName(name: string): string {
  let s = String(name ?? "");
  const cut = Math.max(s.lastIndexOf("/"), s.lastIndexOf("\\"));
  if (cut >= 0) {
    s = s.substring(cut + 1);
  }
  s = s.replace(/[<>:"|?*]/g, "").replace(/[\u0000-\u001f]/g, "").trim();
  s = s.replace(/[. ]+$/, "");
  if (s === "" || s === "." || s === "..") {
    return "";
  }
  return s;
}

export function singersText(singers: unknown): string {
  if (!Array.isArray(singers)) {
    return "未知歌手";
  }
  const res = singers.map((one) => String(one)).filter((one) => one !== "");
  return res.length > 0 ? res.join("/") : "未知歌手";
}

interface HedgeOptions {
  hedgeMs: number;
  sourceTimeoutMs: number;
  budgetMs: number;
  accept?: (res: Response) => boolean;
}

/* 对冲拉取: 第一个源起步, 超过对冲时长仍未返回就并行拉起下一个;
 * 单个源从发起时刻起超过阈值即判失败; 任一源成功即中止其余, 整组只回调一次 */
export function fetchHedged(urls: string[], opts: HedgeOptions): Promise<{ res: Response; url: string } | null> {
  return new Promise((resolve) => {
    if (urls.length === 0) {
      resolve(null);
      return;
    }
    let done = false;
    let next = 0;
    let failures = 0;
    let winner: AbortController | null = null;
    const controllers: AbortController[] = [];
    const budgetTimer = window.setTimeout(() => finish(null), opts.budgetMs);

    const finish = (val: { res: Response; url: string } | null) => {
      if (done) {
        return;
      }
      done = true;
      window.clearTimeout(budgetTimer);
      /* 只中止落选的请求: 胜出的响应还要交给调用方读 body, 中止它会让 body 读取直接抛错 */
      for (const ac of controllers) {
        if (ac !== winner) {
          ac.abort();
        }
      }
      resolve(val);
    };

    const onFail = () => {
      failures += 1;
      if (!done && failures >= urls.length) {
        finish(null);
      }
    };

    const scheduleNext = (delay: number) => {
      if (done) {
        return;
      }
      window.setTimeout(() => {
        if (done || next >= urls.length) {
          return;
        }
        const url = urls[next];
        next += 1;
        const ac = new AbortController();
        controllers.push(ac);
        const srcTimer = window.setTimeout(() => ac.abort(), opts.sourceTimeoutMs);
        fetch(url, { signal: ac.signal, cache: "no-store", credentials: "omit" })
          .then((res) => {
            const ok = res.ok && (opts.accept ? opts.accept(res) : true);
            if (!ok) {
              throw new Error("reject");
            }
            window.clearTimeout(srcTimer);
            winner = ac;
            finish({ res, url });
          })
          .catch(() => {
            window.clearTimeout(srcTimer);
            onFail();
          });
        scheduleNext(opts.hedgeMs);
      }, delay);
    };
    scheduleNext(0);
  });
}

function readJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function lsGet(key: string): string {
  try {
    return window.localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function lsSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* 存储配额不足时丢弃这次写入 */
  }
}

export class OnlineLibrary {
  metaGroups: MetaGroup[] = [];
  spec: OnlineSpec = parseOss([]);
  metaRaw: unknown = [];
  rows: OnlineRow[] = [];
  /* 0 未加载, 1 加载中, 2 已就绪, 3 加载失败 */
  loadState = 0;
  fetching = false;
  /* 最近一次完整拉取是否成功: 缓存模式下仍保持就绪态, 但加载条要按真实结果提示 */
  lastFetchOk = false;
  coverIndex = new Map<string, CoverMeta>();
  lyricsIndex = new Map<string, LyricsMeta>();
  coverUrls = new Map<string, string>();
  lyricsBytes = 0;
  private listeners = new Set<() => void>();
  private health = new Map<string, { fails: number; until: number }>();
  private coverMiss = new Map<string, { fails: number; until: number }>();
  private coverPending = new Map<string, Promise<string>>();
  /* 封面使用者计数: 同一张封面可能同时被播放条与列表行需要, 撤销按计数递减 */
  private coverRefs = new Map<string, number>();
  /* 歌词清理轮次: 清理后旧的在途结果不再落回 */
  private lyricsEpoch = 0;
  private lyricsText = new Map<string, string>();
  private lyricsMiss = new Map<string, { fails: number; until: number }>();
  private lyricsPending = new Map<string, Promise<string>>();
  private rootDown = new Map<string, { until: number; hits: number }>();
  private coverActive = 0;
  private coverQueue: CoverWaiter[] = [];
  private coverTtlDays = design.coverCacheTtlDefaultDays;
  private elrcProbeMiss = new Map<string, number>();
  private notifyScheduled = false;
  private liveOrigins = new Set<string>();
  private retryTimer: number | null = null;
  private pollTimer: number | null = null;
  private retryGap = design.onlineRetryBaseMs;
  private booted = false;

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  /* 通知按 30 毫秒合并: 封面并发完成时只让界面刷新一次 */
  notify(): void {
    if (this.notifyScheduled) {
      return;
    }
    this.notifyScheduled = true;
    window.setTimeout(() => {
      this.notifyScheduled = false;
      for (const fn of this.listeners) {
        fn();
      }
    }, 30);
  }

  loadIndexes(): void {
    this.coverTtlDays = this.readCoverTtlDays();
    const coverRaw = readJson(lsGet(COVER_INDEX_KEY)) as Record<string, CoverMeta> | null;
    if (coverRaw !== null && typeof coverRaw === "object") {
      for (const [name, one] of Object.entries(coverRaw)) {
        if (one && typeof one === "object") {
          this.coverIndex.set(name, one);
        }
      }
    }
    const lyricsRaw = readJson(lsGet(LYRICS_INDEX_KEY)) as Record<string, unknown> | null;
    let legacy = false;
    let changed = false;
    if (lyricsRaw !== null && typeof lyricsRaw === "object") {
      for (const [rawName, raw] of Object.entries(lyricsRaw)) {
        if (raw === null || typeof raw !== "object") {
          continue;
        }
        const one = raw as Record<string, unknown>;
        /* 旧索引按档位拆键且不记档位: 键归一到正文名, 只保留偏移 */
        const name = this.lyricsIndexKeyOf(rawName);
        if (name === "") {
          continue;
        }
        if (rawName !== name || one.tiers === undefined) {
          changed = true;
        }
        const tiers = this.readTiers(one.tiers);
        if (Object.keys(tiers).length === 0 && (Number(one.bytes) || 0) > 0) {
          legacy = true;
        }
        const prev = this.lyricsIndex.get(name);
        const offsetMs = this.clampLyricsOffset(Number(one.offsetMs) || 0);
        const merged = { ...(prev?.tiers ?? {}), ...tiers };
        const at = Math.max(prev?.at ?? 0, Number(one.at) || 0);
        const offset = offsetMs !== 0 ? offsetMs : prev?.offsetMs ?? 0;
        if (offset === 0 && Object.keys(merged).length === 0) {
          continue;
        }
        this.lyricsIndex.set(name, { offsetMs: offset, bytes: this.sumTiers(merged), at, tiers: merged });
      }
    }
    this.recountLyricsBytes();
    if (changed) {
      this.saveLyricsIndex();
    }
    if (legacy) {
      void this.pruneLegacyLyricsCache();
    }
  }

  private saveCoverIndex(): void {
    const obj: Record<string, CoverMeta> = {};
    for (const [k, v] of this.coverIndex) {
      obj[k] = v;
    }
    lsSet(COVER_INDEX_KEY, JSON.stringify(obj));
  }

  private saveLyricsIndex(): void {
    const obj: Record<string, LyricsMeta> = {};
    for (const [k, v] of this.lyricsIndex) {
      obj[k] = v;
    }
    lsSet(LYRICS_INDEX_KEY, JSON.stringify(obj));
  }

  /* 启动: 先用缓存让曲库立即可用, 再后台静默刷新 */
  bootstrap(): void {
    if (this.booted) {
      return;
    }
    this.booted = true;
    this.loadIndexes();
    const metaTxt = lsGet(META_CACHE_KEY);
    const manTxt = lsGet(MANIFEST_CACHE_KEY);
    let restored = false;
    if (metaTxt !== "" && manTxt !== "") {
      const meta = readJson(metaTxt);
      const man = readJson(manTxt);
      const spec = parseOss(meta);
      if (specValid(spec) && Array.isArray(man)) {
        this.setData(meta, man as OnlineRow[]);
        this.loadState = 2;
        restored = true;
      }
    }
    if (!restored) {
      void this.runFetch();
    } else {
      void this.runFetch(true);
      this.schedulePoll();
    }
  }

  private setData(meta: unknown, manifest: unknown): void {
    const nextRows = Array.isArray(manifest)
      ? (manifest as OnlineRow[]).filter((one) => one && typeof one === "object")
      : [];
    this.metaRaw = meta;
    this.metaGroups = parseGroups(meta);
    this.spec = parseOss(meta);
    /* 轮询每次都会拿回同一份清单: 内容没变就不换数组身份,
     * 否则首页与列表会每 30 秒全量重排一次 */
    if (!this.sameRows(this.rows, nextRows)) {
      this.rows = nextRows;
    }
    this.notify();
  }

  /* 清单行身份比较: 行数与每行主文件名, 曲名, 歌手, 时长都一致即视为同一份;
   * 只要有一处不同就换新数组, 由订阅方重建 */
  private sameRows(left: OnlineRow[], right: OnlineRow[]): boolean {
    if (left === right) {
      return true;
    }
    if (left.length !== right.length) {
      return false;
    }
    for (let i = 0; i < left.length; i += 1) {
      const a = left[i] as unknown as Record<string, unknown>;
      const b = right[i] as unknown as Record<string, unknown>;
      if (a["fn"] !== b["fn"] || a["sn"] !== b["sn"] || a["dur"] !== b["dur"]) {
        return false;
      }
      if (JSON.stringify(a["sgr"] ?? null) !== JSON.stringify(b["sgr"] ?? null)) {
        return false;
      }
    }
    return true;
  }

  private async fetchMeta(): Promise<unknown | null> {
    const ranked = this.rank(META_URLS);
    const accept = (res: Response) => {
      const ct = (res.headers.get("content-type") ?? "").toLowerCase();
      return !ct.includes("text/html");
    };
    for (let round = 0; round < 2; round += 1) {
      const got = await fetchHedged(round === 0 ? ranked : this.rank(META_URLS), {
        hedgeMs: design.onlineMetaHedgeMs,
        sourceTimeoutMs: design.onlineSourceTimeoutMs,
        budgetMs: 4500,
        accept
      });
      if (got !== null) {
        const text = await got.res.text();
        const data = readJson(text);
        if (data !== null) {
          this.markOk(got.url);
          return data;
        }
        this.markFail(got.url);
      }
    }
    return null;
  }

  private async fetchManifest(spec: OnlineSpec): Promise<unknown | null> {
    const accept = (res: Response) => {
      const ct = (res.headers.get("content-type") ?? "").toLowerCase();
      return !ct.includes("text/html");
    };
    for (let round = 0; round < 2; round += 1) {
      const got = await fetchHedged(this.rank(spec.manifest), {
        hedgeMs: design.onlineManifestHedgeMs,
        sourceTimeoutMs: design.onlineSourceTimeoutMs,
        budgetMs: 4500,
        accept
      });
      if (got !== null) {
        const data = readJson(await got.res.text());
        if (Array.isArray(data)) {
          this.markOk(got.url);
          return data;
        }
        this.markFail(got.url);
      }
    }
    return null;
  }

  private async runFetch(background = false): Promise<boolean> {
    if (this.fetching) {
      return false;
    }
    this.fetching = true;
    if (!background && this.loadState !== 2) {
      this.loadState = 1;
    }
    this.notify();
    try {
      const meta = await this.fetchMeta();
      if (meta === null) {
        throw new Error("meta");
      }
      const spec = parseOss(meta);
      if (!specValid(spec)) {
        throw new Error("meta invalid");
      }
      const manifest = await this.fetchManifest(spec);
      if (manifest === null) {
        throw new Error("manifest");
      }
      this.setData(meta, manifest);
      this.loadState = 2;
      this.lastFetchOk = true;
      this.retryGap = design.onlineRetryBaseMs;
      this.clearRetry();
      lsSet(META_CACHE_KEY, JSON.stringify(meta));
      lsSet(MANIFEST_CACHE_KEY, JSON.stringify(manifest));
      if (background) {
        this.schedulePoll();
      }
      return true;
    } catch {
      this.lastFetchOk = false;
      if (this.loadState !== 2) {
        this.loadState = 3;
        this.scheduleRetry();
      } else {
        /* 缓存模式下失败保留就绪态, 继续按固定节拍轮询 */
        this.schedulePoll();
      }
      return false;
    } finally {
      this.fetching = false;
      this.notify();
    }
  }

  refreshNow(): boolean {
    if (this.fetching) {
      return false;
    }
    void this.runFetch(true);
    return true;
  }

  private scheduleRetry(): void {
    this.clearRetry();
    const gap = this.retryGap;
    this.retryGap = Math.min(design.onlineRetryMaxMs, this.retryGap + design.onlineRetryStepMs);
    this.retryTimer = window.setTimeout(() => {
      if (this.loadState !== 2) {
        void this.runFetch();
      }
    }, gap);
  }

  private schedulePoll(): void {
    if (this.pollTimer !== null) {
      return;
    }
    this.pollTimer = window.setTimeout(() => {
      this.pollTimer = null;
      /* 页面不可见时不浪费流量与主线程: 回到前台由 visibilitychange 立刻补一次 */
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        this.schedulePoll();
        return;
      }
      void this.runFetch(true);
    }, design.onlineMetaPollMs);
  }

  /* 页面重新可见: 若轮询仍在等下一次, 立即补拉一次, 用户切回来就看到最新曲库 */
  refreshWhenVisible(): void {
    if (this.loadState !== 2) {
      return;
    }
    if (typeof document !== "undefined" && document.visibilityState !== "visible") {
      return;
    }
    if (this.pollTimer === null) {
      return;
    }
    window.clearTimeout(this.pollTimer);
    this.pollTimer = null;
    void this.runFetch(true);
  }

  private clearRetry(): void {
    if (this.retryTimer !== null) {
      window.clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private markOk(url: string): void {
    this.health.delete(url);
    try {
      this.liveOrigins.add(new URL(url).origin);
    } catch {
      /* 地址不合法时忽略 */
    }
  }

  private markFail(url: string): void {
    const one = this.health.get(url) ?? { fails: 0, until: 0 };
    this.health.set(url, { fails: one.fails + 1, until: Date.now() + SOURCE_COOLDOWN_MS });
  }

  /* 来源健康排序: 冷却中的排到末尾但不剔除, 可用主机所属的候选提前 */
  private rank(urls: string[]): string[] {
    const now = Date.now();
    const score = (url: string): number => {
      let s = 0;
      const h = this.health.get(url);
      if (h && h.until > now) {
        s += 2;
      }
      try {
        if (this.liveOrigins.has(new URL(url).origin)) {
          s -= 1;
        }
      } catch {
        /* 地址不合法时按默认顺序 */
      }
      return s;
    };
    return urls
      .map((url, index) => ({ url, index, score: score(url) }))
      .sort((a, b) => (a.score !== b.score ? a.score - b.score : a.index - b.index))
      .map((one) => one.url);
  }

  rowFileName(row: OnlineRow): string {
    return typeof row?.fn === "string" ? row.fn : "";
  }

  onlineIdOfRow(row: OnlineRow): string {
    const fn = this.rowFileName(row);
    return fn === "" ? "" : design.onlineKeyTag + fn + this.spec.fileExt;
  }

  coverNameOfRow(row: OnlineRow): string {
    const fn = this.rowFileName(row);
    return fn === "" || this.spec.coverExt === "" ? "" : sanitizeName(fn + this.spec.coverExt);
  }

  lyricsNameOfRow(row: OnlineRow): string {
    const fn = this.rowFileName(row);
    return fn === "" || this.spec.lrcExt === "" ? "" : sanitizeName(fn + this.spec.lrcExt);
  }

  coverNameOfOnlineKey(key: string): string {
    let s = onlineNameOf(key);
    const fe = this.spec.fileExt;
    if (fe !== "" && s.toLowerCase().endsWith(fe.toLowerCase())) {
      s = s.substring(0, s.length - fe.length);
    }
    return s === "" || this.spec.coverExt === "" ? "" : sanitizeName(s + this.spec.coverExt);
  }

  lyricsNameOfOnlineKey(key: string): string {
    let s = onlineNameOf(key);
    const fe = this.spec.fileExt;
    if (fe !== "" && s.toLowerCase().endsWith(fe.toLowerCase())) {
      s = s.substring(0, s.length - fe.length);
    }
    return s === "" || this.spec.lrcExt === "" ? "" : sanitizeName(s + this.spec.lrcExt);
  }

  rowOfId(onlineId: string): OnlineRow | null {
    for (const row of this.rows) {
      if (this.onlineIdOfRow(row) === onlineId) {
        return row;
      }
    }
    return null;
  }

  private urlsOf(sources: Src[], mainName: string): string[] {
    const res: string[] = [];
    for (const one of sources) {
      if (one.b === "") {
        continue;
      }
      res.push(one.b + encodeURIComponent(mainName + one.e));
    }
    return res;
  }

  private mainNameOf(name: string, ext: string): string {
    if (ext !== "" && name.length > ext.length && name.toLowerCase().endsWith(ext.toLowerCase())) {
      return name.substring(0, name.length - ext.length);
    }
    return name;
  }

  /* 在线音频的全部候选地址: 每个提供音频本体的数据根一条, 冷却中的根排到末尾 */
  mediaUrlCandidates(onlineId: string): string[] {
    const name = onlineNameOf(onlineId);
    if (name === "") {
      return [];
    }
    const main = this.mainNameOf(name, this.spec.fileExt);
    const urls = this.urlsOf(this.spec.fileSrc, main);
    const now = Date.now();
    return urls
      .map((url, index) => {
        const root = this.rootOf(url);
        const down = root === "" ? undefined : this.rootDown.get(root);
        return { url, index, cooling: down !== undefined && down.until > now };
      })
      .sort((a, b) => (a.cooling !== b.cooling ? (a.cooling ? 1 : -1) : a.index - b.index))
      .map((one) => one.url);
  }

  private rootOf(url: string): string {
    for (const group of this.metaGroups) {
      for (const root of group.roots) {
        if (root !== "" && url.startsWith(root)) {
          return root;
        }
      }
    }
    return "";
  }

  /* 在线音频在某个数据根上取不到: 该根进入冷却, 首次一分钟, 之后翻倍到五分钟封顶 */
  markMediaDead(url: string): void {
    const root = this.rootOf(url);
    if (root === "") {
      return;
    }
    const one = this.rootDown.get(root) ?? { until: 0, hits: 0 };
    const hits = one.hits + 1;
    const gap = Math.min(300 * 1000, 60 * 1000 * Math.pow(2, Math.min(hits - 1, 3)));
    this.rootDown.set(root, { until: Date.now() + gap, hits });
  }

  /* 封面: 命中缓存直接给地址, 过期或未缓存时对冲拉取, 全部失败记冷却 */
  coverUrl(name: string): string {
    return this.coverUrls.get(name) ?? "";
  }

  coverExpired(name: string): boolean {
    const meta = this.coverIndex.get(name);
    if (!meta) {
      return true;
    }
    return meta.at + meta.ttl < Date.now();
  }

  /* 封面缓存生命周期: 写入那一刻取当前档位, 改档位不影响已经缓存的封面 */
  getCoverTtlDays(): number {
    return this.coverTtlDays;
  }

  setCoverTtlDays(days: number): number {
    const one = Math.round(Number(days));
    this.coverTtlDays = design.coverCacheTtlDayOptions.includes(one) ? one : design.coverCacheTtlDefaultDays;
    lsSet(COVER_TTL_KEY, String(this.coverTtlDays));
    this.notify();
    return this.coverTtlDays;
  }

  private readCoverTtlDays(): number {
    const one = Math.round(Number(lsGet(COVER_TTL_KEY)));
    return design.coverCacheTtlDayOptions.includes(one) ? one : design.coverCacheTtlDefaultDays;
  }

  /* 封面: 命中缓存直接给地址, 未命中按优先级排队, 同一名称只排一次 */
  requestCover(name: string, force = false): Promise<string> {
    return this.enqueueCover(name, force, "idle");
  }

  /* 可视区封面: 与 requestCover 共用去重与缓存, 排队时插到背景请求之前 */
  requestCoverVisible(name: string, force = false): Promise<string> {
    return this.enqueueCover(name, force, "visible");
  }

  /* 撤销某个名称仍在排队的封面请求: 同一个名字可能被多处同时需要
   * (播放条与列表行共用同一张封面), 按引用计数递减, 最后一个使用者离开才真正撤销;
   * 已在拉取的请求不受影响, 返回是否真的撤掉 */
  releaseCover(name: string): boolean {
    const refs = this.coverRefs.get(name);
    if (refs === undefined) {
      return false;
    }
    if (refs > 1) {
      this.coverRefs.set(name, refs - 1);
      return false;
    }
    this.coverRefs.delete(name);
    const index = this.coverQueue.findIndex((one) => one.name === name);
    if (index < 0) {
      return false;
    }
    const [one] = this.coverQueue.splice(index, 1);
    one.deny();
    return true;
  }

  /* 批量撤销仍在排队的背景请求: 切页或清缓存时调用, 返回撤销条数;
   * 仍被使用者持有引用的不撤, 避免把别人正在等的封面一起取消 */
  releaseIdleCovers(): number {
    let count = 0;
    for (let i = this.coverQueue.length - 1; i >= 0; i -= 1) {
      const one = this.coverQueue[i];
      if (one.priority !== "idle" || (this.coverRefs.get(one.name) ?? 0) > 0) {
        continue;
      }
      this.coverQueue.splice(i, 1);
      one.deny();
      count += 1;
    }
    return count;
  }

  /* 撤销所有已无人持有的排队请求(不论优先级): 页面卸载时调用最安全,
   * 每个使用者自己的引用在 useCover 卸载时已经释放, 这里只清掉没人等的残项 */
  releaseUnownedCovers(): number {
    let count = 0;
    for (let i = this.coverQueue.length - 1; i >= 0; i -= 1) {
      const one = this.coverQueue[i];
      if ((this.coverRefs.get(one.name) ?? 0) > 0) {
        continue;
      }
      this.coverQueue.splice(i, 1);
      one.deny();
      count += 1;
    }
    return count;
  }

  /* 队列概况: 供设置页与调试查看 */
  coverQueueStats(): { active: number; queued: number; visibleQueued: number } {
    let visibleQueued = 0;
    for (const one of this.coverQueue) {
      if (one.priority === "visible") {
        visibleQueued += 1;
      }
    }
    return { active: this.coverActive, queued: this.coverQueue.length, visibleQueued };
  }

  private enqueueCover(name: string, force: boolean, priority: CoverPriority): Promise<string> {
    if (name === "") {
      return Promise.resolve("");
    }
    const known = this.coverUrls.get(name);
    if (known !== undefined && !force) {
      return Promise.resolve(known);
    }
    const pending = this.coverPending.get(name);
    if (pending !== undefined) {
      /* 已排队时只提升优先级, 在途请求无法改档; 记一个引用, 撤销要等最后一个使用者 */
      this.coverRefs.set(name, (this.coverRefs.get(name) ?? 0) + 1);
      this.promoteCover(name);
      return pending;
    }
    /* 多次失败只限制冷却时长, 不做会话内永久拉黑: 网络恢复后下一次请求要能成功 */
    const miss = this.coverMiss.get(name);
    if (miss !== undefined && miss.until > Date.now()) {
      return Promise.resolve("");
    }
    this.coverRefs.set(name, (this.coverRefs.get(name) ?? 0) + 1);
    const task = this.limitedCover(name, force, priority).finally(() => {
      this.coverPending.delete(name);
      /* 请求结束即清引用: 之后再有使用者是新的一次请求 */
      this.coverRefs.delete(name);
    });
    this.coverPending.set(name, task);
    return task;
  }

  private promoteCover(name: string): void {
    for (const one of this.coverQueue) {
      if (one.name === name) {
        one.priority = "visible";
      }
    }
  }

  /* 封面并发上限: 整页卡片与列表行会同时请求, 超过上限的按优先级排队 */
  private async limitedCover(name: string, force: boolean, priority: CoverPriority): Promise<string> {
    const granted = await this.acquireCover(name, priority);
    if (!granted) {
      /* 排队期间被撤销: 交给调用方回退默认图标 */
      return "";
    }
    try {
      return await this.loadCover(name, force);
    } finally {
      this.releaseCoverSlot();
    }
  }

  private acquireCover(name: string, priority: CoverPriority): Promise<boolean> {
    if (this.coverActive < design.coverConcurrency) {
      this.coverActive += 1;
      return Promise.resolve(true);
    }
    return new Promise((resolve) => {
      this.coverQueue.push({
        name,
        priority,
        grant: () => {
          this.coverActive += 1;
          resolve(true);
        },
        deny: () => resolve(false)
      });
    });
  }

  private releaseCoverSlot(): void {
    this.coverActive = Math.max(0, this.coverActive - 1);
    const next = this.takeCoverWaiter();
    if (next !== undefined) {
      next.grant();
    }
  }

  /* 可视区优先: 先取最高优先级的第一个, 同档按先来后到 */
  private takeCoverWaiter(): CoverWaiter | undefined {
    let index = -1;
    for (let i = 0; i < this.coverQueue.length; i += 1) {
      if (this.coverQueue[i].priority === "visible") {
        index = i;
        break;
      }
    }
    if (index < 0) {
      index = 0;
    }
    const [one] = this.coverQueue.splice(index, 1);
    return one;
  }

  private async loadCover(name: string, force: boolean): Promise<string> {
    const cached = await this.readCoverBlob(name);
    if (cached !== null && !force && !this.coverExpired(name)) {
      const url = URL.createObjectURL(cached);
      this.coverUrls.set(name, url);
      this.notify();
      return url;
    }
    const ext = this.spec.coverExt;
    const main = this.mainNameOf(name, ext);
    const urls = this.urlsOf(this.spec.coverSrc, main);
    const got = await fetchHedged(this.rank(urls), {
      hedgeMs: design.onlineCoverHedgeMs,
      sourceTimeoutMs: design.onlineSourceTimeoutMs,
      budgetMs: 4000,
      accept: (res) => {
        const ct = (res.headers.get("content-type") ?? "").toLowerCase();
        return !ct.includes("text/") && !ct.includes("json");
      }
    });
    if (got === null) {
      const one = this.coverMiss.get(name) ?? { fails: 0, until: 0 };
      this.coverMiss.set(name, { fails: one.fails + 1, until: Date.now() + MISS_COOLDOWN_MS });
      return "";
    }
    const blob = await got.res.blob();
    if (blob.size === 0) {
      return "";
    }
    const ttl = this.coverTtlDays * 24 * 3600 * 1000;
    this.coverIndex.set(name, { bytes: blob.size, at: Date.now(), ttl });
    this.saveCoverIndex();
    await this.writeCoverBlob(name, blob);
    const old = this.coverUrls.get(name);
    if (old !== undefined) {
      URL.revokeObjectURL(old);
    }
    const url = URL.createObjectURL(blob);
    this.coverUrls.set(name, url);
    this.markOk(got.url);
    this.notify();
    return url;
  }

  private cacheName(kind: string): string {
    return "cm-" + kind;
  }

  private async cacheOpen(kind: string): Promise<Cache | null> {
    if (typeof caches === "undefined") {
      return null;
    }
    try {
      return await caches.open(this.cacheName(kind));
    } catch {
      return null;
    }
  }

  private cacheKey(kind: string, name: string): string {
    return "https://cm.local/" + kind + "/" + encodeURIComponent(name);
  }

  private async readCoverBlob(name: string): Promise<Blob | null> {
    const cache = await this.cacheOpen("covers");
    if (cache === null) {
      return null;
    }
    const res = await cache.match(this.cacheKey("covers", name));
    return res ? await res.blob() : null;
  }

  private async writeCoverBlob(name: string, blob: Blob): Promise<void> {
    const cache = await this.cacheOpen("covers");
    if (cache === null) {
      return;
    }
    await cache.put(this.cacheKey("covers", name), new Response(blob)).catch(() => undefined);
  }

  coverStats(): { count: number; bytes: number } {
    let bytes = 0;
    let count = 0;
    for (const one of this.coverIndex.values()) {
      bytes += one.bytes;
      count += 1;
    }
    return { count, bytes };
  }

  /* 缓存占用: 索引给出条数与字节, 浏览器配额取 navigator.storage.estimate, 取不到时为 null */
  async cacheUsage(): Promise<CacheUsage> {
    const covers = this.coverStats();
    const lyrics = this.lyricsStats();
    let quota: number | null = null;
    let usage: number | null = null;
    try {
      if (typeof navigator !== "undefined" && navigator.storage !== undefined && typeof navigator.storage.estimate === "function") {
        const one = await navigator.storage.estimate();
        quota = typeof one.quota === "number" ? one.quota : null;
        usage = typeof one.usage === "number" ? one.usage : null;
      }
    } catch {
      /* 浏览器不支持或被隐私模式拒绝时按未知处理, 不影响索引统计 */
      quota = null;
      usage = null;
    }
    return {
      coverCount: covers.count,
      coverBytes: covers.bytes,
      lyricsCount: lyrics.count,
      lyricsBytes: lyrics.bytes,
      quota,
      usage
    };
  }

  async clearCovers(): Promise<void> {
    /* 排队中的背景请求一并撤销, 避免清理后立刻又被排满; 在途请求无法中止 */
    this.releaseIdleCovers();
    for (const url of this.coverUrls.values()) {
      URL.revokeObjectURL(url);
    }
    this.coverUrls.clear();
    this.coverIndex.clear();
    this.coverMiss.clear();
    this.saveCoverIndex();
    const cache = await this.cacheOpen("covers");
    if (cache !== null) {
      for (const key of await cache.keys()) {
        if (key.url.includes("/covers/")) {
          await cache.delete(key);
        }
      }
    }
    this.notify();
  }

  /* 歌词缓存条数按正文计, 只有偏移的记录不算缓存 */
  lyricsStats(): { count: number; bytes: number } {
    return { count: this.lyricsBodyCount(), bytes: this.lyricsBytes };
  }

  /* 偏移按正文索引名存: 入参可以是带档位后缀的缓存键, 两档共用同一份偏移 */
  lyricsOffsetMs(name: string): number {
    const key = this.lyricsIndexKeyOf(name);
    return key === "" ? 0 : this.lyricsIndex.get(key)?.offsetMs ?? 0;
  }

  setLyricsOffsetMs(name: string, ms: number): void {
    const key = this.lyricsIndexKeyOf(name);
    if (key === "") {
      return;
    }
    const one = this.lyricsIndex.get(key);
    const clamped = this.clampLyricsOffset(ms);
    if (clamped === 0) {
      /* 零偏移不保留记录: 有正文时只把偏移归零, 没有正文时整条删除 */
      if (one === undefined) {
        return;
      }
      if (one.bytes > 0) {
        this.lyricsIndex.set(key, { ...one, offsetMs: 0 });
      } else {
        this.lyricsIndex.delete(key);
      }
    } else {
      this.lyricsIndex.set(key, { offsetMs: clamped, bytes: one?.bytes ?? 0, at: one?.at ?? Date.now(), tiers: one?.tiers ?? {} });
    }
    this.recountLyricsBytes();
    this.saveLyricsIndex();
    this.notify();
  }

  async clearLyrics(): Promise<void> {
    this.lyricsText.clear();
    this.lyricsMiss.clear();
    this.elrcProbeMiss.clear();
    /* 在途请求作废: 轮次号一变, 旧结果不再写回内存与磁盘, 避免刚清完又被旧响应填回 */
    this.lyricsEpoch += 1;
    this.lyricsPending.clear();
    /* 只删正文, 手动对齐的歌词偏移保留在索引里 */
    for (const [name, one] of Array.from(this.lyricsIndex.entries())) {
      if (one.offsetMs !== 0) {
        this.lyricsIndex.set(name, { offsetMs: one.offsetMs, bytes: 0, at: one.at, tiers: {} });
      } else {
        this.lyricsIndex.delete(name);
      }
    }
    this.recountLyricsBytes();
    this.saveLyricsIndex();
    const cache = await this.cacheOpen("lyrics");
    if (cache !== null) {
      for (const key of await cache.keys()) {
        await cache.delete(key);
      }
    }
    this.notify();
  }

  /* 歌词: 缓存键按档位分离; 增强档先取 elrc, 取不到退回 lrc 并按 lrc 键落盘 */
  async requestLyrics(lyricsName: string, enhanced: boolean): Promise<string> {
    if (lyricsName === "") {
      return "";
    }
    const key = this.lyricsCacheKey(lyricsName, enhanced ? "elrc" : "lrc");
    const cached = this.lyricsText.get(key);
    if (cached !== undefined) {
      return cached;
    }
    const pending = this.lyricsPending.get(key);
    if (pending !== undefined) {
      return pending;
    }
    /* 与封面同一口径: 只按冷却期限制, 冷却到期后允许重试 */
    const miss = this.lyricsMiss.get(key);
    if (miss !== undefined && miss.until > Date.now()) {
      return "";
    }
    /* 记下发起时的清理轮次: 期间清过缓存的结果直接丢弃 */
    const epoch = this.lyricsEpoch;
    const task = this.loadLyrics(lyricsName, enhanced, epoch).finally(() => {
      if (this.lyricsPending.get(key) === task) {
        this.lyricsPending.delete(key);
      }
    });
    this.lyricsPending.set(key, task);
    return task;
  }

  private async loadLyrics(lyricsName: string, enhanced: boolean, epoch: number): Promise<string> {
    const tier: LyricsTier = enhanced ? "elrc" : "lrc";
    const cached = await this.cachedLyrics(lyricsName, tier);
    if (cached !== "") {
      return cached;
    }
    const base = this.baseLyricsName(lyricsName);
    if (base === "") {
      return "";
    }
    /* 增强档先探测 elrc: 失败不落盘, 只压一小段冷却, 之后再开增强仍会重试 */
    if (tier === "elrc" && this.spec.elrcSrc.length > 0 && !this.elrcProbeCooling(this.lyricsCacheKey(lyricsName, "elrc"))) {
      const text = await this.fetchLyricsTier(this.spec.elrcSrc, base);
      if (text !== "") {
        /* 期间清过缓存: 这份结果已经不该再写回 */
        if (epoch !== this.lyricsEpoch) {
          return "";
        }
        await this.storeLyrics(lyricsName, "elrc", text);
        return text;
      }
      this.elrcProbeMiss.set(this.lyricsCacheKey(lyricsName, "elrc"), Date.now() + ELRC_PROBE_COOLDOWN_MS);
    }
    /* 增强档取不到 elrc 时按 lrc 的键落盘, 下次开增强仍会重新探测 elrc */
    const plain = await this.cachedLyrics(lyricsName, "lrc");
    if (plain !== "") {
      return plain;
    }
    if (this.spec.lrcSrc.length > 0) {
      const text = await this.fetchLyricsTier(this.spec.lrcSrc, base);
      if (text !== "") {
        if (epoch !== this.lyricsEpoch) {
          return "";
        }
        await this.storeLyrics(lyricsName, "lrc", text);
        return text;
      }
    }
    const key = this.lyricsCacheKey(lyricsName, tier);
    const one = this.lyricsMiss.get(key) ?? { fails: 0, until: 0 };
    this.lyricsMiss.set(key, { fails: one.fails + 1, until: Date.now() + MISS_COOLDOWN_MS });
    return "";
  }

  baseLyricsName(lyricsName: string): string {
    for (const ext of [this.spec.lrcExt, this.spec.elrcExt]) {
      if (ext !== "" && lyricsName.toLowerCase().endsWith(ext.toLowerCase())) {
        return lyricsName.substring(0, lyricsName.length - ext.length);
      }
    }
    return this.mainNameOf(lyricsName, this.spec.lrcExt);
  }

  /* 歌词缓存键: 正文与 Cache Storage 都按档位分开, 与 useLyrics 的 variant 同口径 */
  private lyricsCacheKey(lyricsName: string, tier: LyricsTier): string {
    const name = this.lyricsIndexKeyOf(lyricsName);
    return (name === "" ? lyricsName : name) + "#" + tier;
  }

  /* 索引键: 去掉档位后缀并归一到普通档歌词名, 一份歌词只有一条记录 */
  private lyricsIndexKeyOf(name: string): string {
    let s = String(name ?? "").trim();
    for (const suffix of ["#elrc", "#lrc"]) {
      if (s.endsWith(suffix)) {
        s = s.substring(0, s.length - suffix.length);
        break;
      }
    }
    if (s === "") {
      return "";
    }
    const main = this.baseLyricsName(s);
    return main === "" ? "" : main + this.spec.lrcExt;
  }

  private clampLyricsOffset(ms: number): number {
    const one = Math.round(Number(ms));
    if (!Number.isFinite(one)) {
      return 0;
    }
    return Math.max(-design.lyricsOffsetMaxMs, Math.min(design.lyricsOffsetMaxMs, one));
  }

  /* 读盘索引里的各档字节: 只认 lrc 与 elrc 两个键 */
  private readTiers(value: unknown): Record<string, number> {
    const res: Record<string, number> = {};
    if (value === null || typeof value !== "object") {
      return res;
    }
    for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
      const one = Number(raw);
      if ((key === "lrc" || key === "elrc") && Number.isFinite(one) && one > 0) {
        res[key] = one;
      }
    }
    return res;
  }

  private sumTiers(tiers: Record<string, number>): number {
    let sum = 0;
    for (const one of Object.values(tiers)) {
      sum += one;
    }
    return sum;
  }

  /* 索引里的正文条数: 只有偏移的记录不算缓存 */
  private lyricsBodyCount(): number {
    let count = 0;
    for (const one of this.lyricsIndex.values()) {
      if (one.bytes > 0) {
        count += 1;
      }
    }
    return count;
  }

  private recountLyricsBytes(): void {
    let sum = 0;
    for (const one of this.lyricsIndex.values()) {
      sum += one.bytes;
    }
    this.lyricsBytes = sum;
  }

  /* 写索引: 同一份歌词按档位记字节, 总字节由各档相加, 偏移沿用原值 */
  private indexLyrics(lyricsName: string, tier: LyricsTier, bytes: number): void {
    const name = this.lyricsIndexKeyOf(lyricsName);
    if (name === "") {
      return;
    }
    const one = this.lyricsIndex.get(name);
    const tiers: Record<string, number> = { ...(one?.tiers ?? {}), [tier]: bytes };
    this.lyricsIndex.set(name, { offsetMs: one?.offsetMs ?? 0, bytes: this.sumTiers(tiers), at: Date.now(), tiers });
    this.recountLyricsBytes();
    this.saveLyricsIndex();
  }

  /* 先看内存再看 Cache Storage, 命中时把字节补回索引 */
  private async cachedLyrics(lyricsName: string, tier: LyricsTier): Promise<string> {
    const key = this.lyricsCacheKey(lyricsName, tier);
    const known = this.lyricsText.get(key);
    if (known !== undefined) {
      return known;
    }
    const stored = await this.readLyricsCache(key);
    if (stored === "") {
      return "";
    }
    this.lyricsText.set(key, stored);
    /* 与写入同一口径: 索引存的是 UTF-8 字节, 这里用字符数会让中文歌词的统计偏小约三倍,
     * 预算也随之放宽 */
    this.indexLyrics(lyricsName, tier, byteLengthOf(stored));
    return stored;
  }

  private async storeLyrics(lyricsName: string, tier: LyricsTier, text: string): Promise<void> {
    const key = this.lyricsCacheKey(lyricsName, tier);
    this.lyricsText.set(key, text);
    this.indexLyrics(lyricsName, tier, byteLengthOf(text));
    await this.writeLyricsCache(key, text);
    await this.trimLyrics();
    this.notify();
  }

  private elrcProbeCooling(key: string): boolean {
    const until = this.elrcProbeMiss.get(key);
    if (until === undefined) {
      return false;
    }
    if (until <= Date.now()) {
      this.elrcProbeMiss.delete(key);
      return false;
    }
    return true;
  }

  /* 单个档位的歌词拉取: 全部候选源都失败或内容不可用时返回空串 */
  private async fetchLyricsTier(sources: Src[], base: string): Promise<string> {
    const urls = this.urlsOf(sources, base);
    const got = await fetchHedged(this.rank(urls), {
      hedgeMs: design.onlineLyricsHedgeMs,
      sourceTimeoutMs: design.onlineSourceTimeoutMs,
      budgetMs: 4000,
      accept: (res) => {
        const ct = (res.headers.get("content-type") ?? "").toLowerCase();
        return !ct.includes("html");
      }
    });
    if (got === null) {
      return "";
    }
    const text = await got.res.text();
    if (!lyricsTextUsable(text)) {
      this.markFail(got.url);
      return "";
    }
    this.markOk(got.url);
    return text;
  }

  /* 旧版本的歌词缓存键不带档位后缀: 清掉, 避免与新的分档键并存占配额 */
  private async pruneLegacyLyricsCache(): Promise<void> {
    const cache = await this.cacheOpen("lyrics");
    if (cache === null) {
      return;
    }
    for (const key of await cache.keys()) {
      if (!key.url.includes("%23lrc") && !key.url.includes("%23elrc")) {
        await cache.delete(key);
      }
    }
  }

  private async readLyricsCache(name: string): Promise<string> {
    const cache = await this.cacheOpen("lyrics");
    if (cache === null) {
      return "";
    }
    const res = await cache.match(this.cacheKey("lyrics", name));
    return res ? await res.text() : "";
  }

  private async writeLyricsCache(name: string, text: string): Promise<void> {
    const cache = await this.cacheOpen("lyrics");
    if (cache === null) {
      return;
    }
    await cache.put(this.cacheKey("lyrics", name), new Response(text, { headers: { "content-type": "text/plain; charset=utf-8" } })).catch(() => undefined);
  }

  /* 歌词缓存按字节预算与条数双重上限淘汰: 超出时删最久未使用的正文, 偏移记录不参与 */
  async trimLyrics(): Promise<void> {
    if (this.lyricsBytes <= LYRICS_BUDGET_BYTES && this.lyricsBodyCount() <= LYRICS_MAX_ENTRIES) {
      return;
    }
    const list = Array.from(this.lyricsIndex.entries()).sort((a, b) => a[1].at - b[1].at);
    const cache = await this.cacheOpen("lyrics");
    for (const [name, meta] of list) {
      if (this.lyricsBytes <= LYRICS_BUDGET_BYTES && this.lyricsBodyCount() <= LYRICS_MAX_ENTRIES) {
        break;
      }
      if (meta.bytes === 0) {
        continue;
      }
      for (const tier of ["lrc", "elrc"]) {
        const key = name + "#" + tier;
        this.lyricsText.delete(key);
        if (cache !== null) {
          await cache.delete(this.cacheKey("lyrics", key));
        }
      }
      this.lyricsBytes -= meta.bytes;
      if (meta.offsetMs !== 0) {
        this.lyricsIndex.set(name, { offsetMs: meta.offsetMs, bytes: 0, at: meta.at, tiers: {} });
      } else {
        this.lyricsIndex.delete(name);
      }
    }
    this.recountLyricsBytes();
    this.saveLyricsIndex();
  }
}

export const online = new OnlineLibrary();
