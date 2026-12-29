/* 数据模型: 在线条目, 曲库元信息, 界面偏好与加载进度 */

export type RouteId = "home" | "likedlist" | "recentlist" | "settings" | "theme" | "profile";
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

/* 登录记录: 与桌面端 account.json 同字段, 落 localStorage */
export interface AccountRecord {
  email: string;
  loginAt: number;
  sign: string;
  sessionKey: string;
}

/* 听歌上报状态: 与桌面端 listenState.json 同字段 */
export interface ListenState {
  totalSeconds: number;
  pendingSeconds: number;
}

/* 全端听歌明细: 固定覆盖桌面端与网页端 */
export interface ClientListenDetail {
  client: string;
  totalSeconds: number;
  daySeconds: number;
}

/* 用户页与交互状态: 头像与提示不落盘 */
export interface UserUiState {
  phase: 0 | 1 | 2;
  codeSent: boolean;
  codeSentTo: string;
  resendAt: number;
  hint: string;
  hintError: boolean;
  avatarSmall: string;
  avatarLarge: string;
  avatarRev: number;
  nowMs: number;
  clients: ClientListenDetail[];
  cooldownUntil: number;
}

export interface UserState {
  account: AccountRecord;
  listen: ListenState;
  ui: UserUiState;
  signOk: boolean;
  loggedIn: boolean;
  qqNumber: string;
  expireAt: number;
  resendLeftSeconds: number;
}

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
