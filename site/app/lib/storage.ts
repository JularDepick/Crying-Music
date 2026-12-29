/* 浏览器侧持久化: 偏好与列表走 localStorage */

export function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") {
    return fallback;
  }
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null) {
      return fallback;
    }
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeJson(key: string, value: unknown): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 配额不足时丢弃这次写入 */
  }
}

export const STORAGE_KEYS = {
  ui: "cm.ui",
  /* 断点小记录: 只记当前曲目与位置, 队列在 IndexedDB 里 */
  playhead: "cm.playhead",
  liked: "cm.liked",
  recent: "cm.recent",
  play: "cm.play",
  account: "cm.account",
  listenState: "cm.listenState"
} as const;
