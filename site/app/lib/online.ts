/* 在线曲库: 元信息候选源, 分组解析, 对冲拉取, 来源健康度, 封面与歌词缓存;
 * 浏览器侧用 fetch 与 Cache Storage 承载缓存 */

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
const LYRICS_INDEX_KEY = "cm.online.lyricsIndex";
const LYRICS_BUDGET_BYTES = 4 * 1024 * 1024;
const LYRICS_MAX_ENTRIES = 400;
const SOURCE_COOLDOWN_MS = 45 * 1000;
const MISS_COOLDOWN_MS = 30 * 1000;
const MISS_LIMIT = 3;

interface Src {
  b: string;
  e: string;
}

export interface CoverMeta {
  bytes: number;
  at: number;
  ttl: number;
}

export interface LyricsMeta {
  offsetMs: number;
  bytes: number;
  at: number;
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
  private lyricsText = new Map<string, string>();
  private lyricsMiss = new Map<string, { fails: number; until: number }>();
  private lyricsPending = new Map<string, Promise<string>>();
  private rootDown = new Map<string, { until: number; hits: number }>();
  private coverActive = 0;
  private coverWaiters: (() => void)[] = [];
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
    const coverRaw = readJson(lsGet(COVER_INDEX_KEY)) as Record<string, CoverMeta> | null;
    if (coverRaw !== null && typeof coverRaw === "object") {
      for (const [name, one] of Object.entries(coverRaw)) {
        if (one && typeof one === "object") {
          this.coverIndex.set(name, one);
        }
      }
    }
    const lyricsRaw = readJson(lsGet(LYRICS_INDEX_KEY)) as Record<string, LyricsMeta> | null;
    if (lyricsRaw !== null && typeof lyricsRaw === "object") {
      for (const [name, one] of Object.entries(lyricsRaw)) {
        if (one && typeof one === "object") {
          this.lyricsIndex.set(name, { offsetMs: Number(one.offsetMs) || 0, bytes: Number(one.bytes) || 0, at: Number(one.at) || 0 });
          this.lyricsBytes += Number(one.bytes) || 0;
        }
      }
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
    this.metaRaw = meta;
    this.metaGroups = parseGroups(meta);
    this.spec = parseOss(meta);
    this.rows = Array.isArray(manifest) ? (manifest as OnlineRow[]).filter((one) => one && typeof one === "object") : [];
    this.notify();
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
      void this.runFetch(true);
    }, design.onlineMetaPollMs);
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

  async requestCover(name: string, force = false): Promise<string> {
    if (name === "") {
      return "";
    }
    const known = this.coverUrls.get(name);
    if (known && !force) {
      return known;
    }
    const pending = this.coverPending.get(name);
    if (pending) {
      return pending;
    }
    const miss = this.coverMiss.get(name);
    if (miss && (miss.until > Date.now() || miss.fails >= MISS_LIMIT)) {
      return "";
    }
    const task = this.limitedCover(name, force).finally(() => {
      this.coverPending.delete(name);
    });
    this.coverPending.set(name, task);
    return task;
  }

  /* 封面并发上限: 整页卡片与列表行会同时请求, 超过上限的排队等待 */
  private async limitedCover(name: string, force: boolean): Promise<string> {
    await this.acquireCover();
    try {
      return await this.loadCover(name, force);
    } finally {
      this.releaseCover();
    }
  }

  private acquireCover(): Promise<void> {
    if (this.coverActive < 6) {
      this.coverActive += 1;
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.coverWaiters.push(() => {
        this.coverActive += 1;
        resolve();
      });
    });
  }

  private releaseCover(): void {
    this.coverActive = Math.max(0, this.coverActive - 1);
    const next = this.coverWaiters.shift();
    if (next !== undefined) {
      next();
    }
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
    const ttl = design.coverCacheTtlDefaultDays * 24 * 3600 * 1000;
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

  async clearCovers(): Promise<void> {
    this.coverIndex.clear();
    this.coverUrls.clear();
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

  lyricsStats(): { count: number; bytes: number } {
    return { count: this.lyricsIndex.size, bytes: this.lyricsBytes };
  }

  lyricsOffsetMs(name: string): number {
    return this.lyricsIndex.get(name)?.offsetMs ?? 0;
  }

  setLyricsOffsetMs(name: string, ms: number): void {
    const one = this.lyricsIndex.get(name);
    const clamped = Math.max(-5000, Math.min(5000, Math.round(ms)));
    this.lyricsIndex.set(name, { offsetMs: clamped, bytes: one?.bytes ?? 0, at: Date.now() });
    this.saveLyricsIndex();
    this.notify();
  }

  async clearLyrics(): Promise<void> {
    this.lyricsText.clear();
    this.lyricsIndex.clear();
    this.lyricsBytes = 0;
    this.saveLyricsIndex();
    const cache = await this.cacheOpen("lyrics");
    if (cache !== null) {
      for (const key of await cache.keys()) {
        await cache.delete(key);
      }
    }
    this.notify();
  }

  /* 歌词: 增强档先取 elrc, 全部源失败退回 lrc, 缓存名仍按 elrc 落盘 */
  async requestLyrics(lyricsName: string, enhanced: boolean): Promise<string> {
    if (lyricsName === "") {
      return "";
    }
    const cached = this.lyricsText.get(lyricsName);
    if (cached !== undefined) {
      return cached;
    }
    const pending = this.lyricsPending.get(lyricsName);
    if (pending) {
      return pending;
    }
    const miss = this.lyricsMiss.get(lyricsName);
    if (miss && (miss.until > Date.now() || miss.fails >= MISS_LIMIT)) {
      return "";
    }
    const task = this.loadLyrics(lyricsName, enhanced).finally(() => {
      this.lyricsPending.delete(lyricsName);
    });
    this.lyricsPending.set(lyricsName, task);
    return task;
  }

  private async loadLyrics(lyricsName: string, enhanced: boolean): Promise<string> {
    const stored = await this.readLyricsCache(lyricsName);
    if (stored !== "") {
      this.lyricsText.set(lyricsName, stored);
      return stored;
    }
    const base = this.baseLyricsName(lyricsName);
    const tiers: { src: Src[]; ext: string }[] = [];
    if (enhanced && this.spec.elrcSrc.length > 0) {
      tiers.push({ src: this.spec.elrcSrc, ext: this.spec.elrcExt });
    }
    if (this.spec.lrcSrc.length > 0) {
      tiers.push({ src: this.spec.lrcSrc, ext: this.spec.lrcExt });
    }
    for (const tier of tiers) {
      const urls = this.urlsOf(tier.src, base);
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
        continue;
      }
      const text = await got.res.text();
      if (!lyricsTextUsable(text)) {
        this.markFail(got.url);
        continue;
      }
      this.markOk(got.url);
      this.lyricsText.set(lyricsName, text);
      this.lyricsIndex.set(lyricsName, { ...(this.lyricsIndex.get(lyricsName) ?? { offsetMs: 0 }), bytes: text.length, at: Date.now() });
      this.lyricsBytes += text.length;
      this.saveLyricsIndex();
      await this.writeLyricsCache(lyricsName, text);
      await this.trimLyrics();
      this.notify();
      return text;
    }
    const one = this.lyricsMiss.get(lyricsName) ?? { fails: 0, until: 0 };
    this.lyricsMiss.set(lyricsName, { fails: one.fails + 1, until: Date.now() + MISS_COOLDOWN_MS });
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

  /* 歌词缓存按字节预算与条数双重上限淘汰: 超出时删最久未使用的条目 */
  async trimLyrics(): Promise<void> {
    if (this.lyricsBytes <= LYRICS_BUDGET_BYTES && this.lyricsIndex.size <= LYRICS_MAX_ENTRIES) {
      return;
    }
    const list = Array.from(this.lyricsIndex.entries()).sort((a, b) => a[1].at - b[1].at);
    const cache = await this.cacheOpen("lyrics");
    for (const [name, meta] of list) {
      if (this.lyricsBytes <= LYRICS_BUDGET_BYTES && this.lyricsIndex.size <= LYRICS_MAX_ENTRIES) {
        break;
      }
      if (cache !== null) {
        await cache.delete(this.cacheKey("lyrics", name));
      }
      this.lyricsText.delete(name);
      this.lyricsIndex.delete(name);
      this.lyricsBytes -= meta.bytes;
    }
    this.saveLyricsIndex();
  }
}

export const online = new OnlineLibrary();
