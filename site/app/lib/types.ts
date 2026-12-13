/* 数据模型: 在线条目, 曲库元信息, 界面偏好与加载进度 */

export type RouteId = "home" | "likedlist" | "recentlist" | "settings" | "theme";
export type PageId = RouteId | "result";

export interface Entry {
  /* 在线标识: 固定前缀 + 主文件名 + 音频扩展名, 与数据根无关 */
  key: string;
  songname: string;
  singer: string;
  online: boolean;
  onlineId: string;
  coverName: string;
  lyricsName: string;
  duration: number;
  liked: boolean;
  checked: boolean;
}

export interface OnlineRow {
  fn: string;
  sn?: string;
  sgr?: string[];
  dur?: number;
}

export interface MetaGroup {
  roots: string[];
  res: Record<string, string>;
}

export interface OnlineSpec {
  manifest: string[];
  fileSrc: { b: string; e: string }[];
  fileExt: string;
  coverSrc: { b: string; e: string }[];
  coverExt: string;
  lrcSrc: { b: string; e: string }[];
  lrcExt: string;
  elrcSrc: { b: string; e: string }[];
  elrcExt: string;
}

export type SortKey = "" | "songname" | "singer" | "duration";
export type PlayMode = 0 | 1 | 2 | 3;

export interface LoadingState {
  using: boolean;
  value: number;
  tip: string;
  owner: string;
}

/* 设置页分类: 作为界面偏好保存, 刷新后仍停在原分类 */
export type SettingsTab = "lyrics" | "keys" | "about";

export interface UiState {
  sidebarSpread: boolean;
  page: RouteId;
  themeId: string;
  settingsTab: SettingsTab;
  lyricsEnhanced: boolean;
  lyricsFont: string;
  lyricsFontSize: number;
  lyricsColor: string;
  lyricsAnchor: number;
  shortcuts: Record<string, string>;
}