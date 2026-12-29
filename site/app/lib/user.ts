/* 用户系统: 验证码登录, 签名复核, 头像缓存, 资料拉取, 听歌上报与待补报 */
import { readJson, writeJson, STORAGE_KEYS } from "./storage";
import { requestUserApi, protocolMismatchMessage, type ApiResult } from "./userApi";
import { verifyLoginSign, levelOf } from "./userSign";
import { withBasePath } from "./basePath";
import type { AccountRecord, ClientListenDetail, ListenState, UserState, UserUiState } from "./types";

const LOGIN_KEEP_DAYS = 7;
const RESEND_FALLBACK_SECONDS = 60;
const AVATAR_SPEC_SMALL = 100;
const AVATAR_SPEC_LARGE = 640;
const AVATAR_CACHE = "cm-avatars";
const SITE_DAILY_MAX_SECONDS = 18000;
const EMAIL_PATTERN = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,24}$/;
const CODE_PATTERN = /^[0-9]{6}$/;

export function normalizeEmail(raw: string): string {
  return String(raw ?? "").trim().toLowerCase();
}

export function isMailValid(email: string): boolean {
  return email !== "" && email.length <= 254 && EMAIL_PATTERN.test(email);
}

export function qqNumberOf(email: string): string {
  const one = normalizeEmail(email);
  if (!one.endsWith("@qq.com")) {
    return "";
  }
  const head = one.slice(0, -7);
  return /^[0-9]{5,12}$/.test(head) ? head : "";
}

function avatarUrlOf(qq: string, spec: number): string {
  return "https://q.qlogo.cn/headimg_dl?dst_uin=" + qq + "&spec=" + String(spec) + "&img_type=jpg";
}

function emptyAccount(): AccountRecord {
  return { email: "", loginAt: 0, sign: "", sessionKey: "" };
}

function emptyListen(): ListenState {
  return { totalSeconds: 0, pendingSeconds: 0 };
}

function emptyUi(): UserUiState {
  return {
    phase: 0,
    codeSent: false,
    codeSentTo: "",
    resendAt: 0,
    hint: "",
    hintError: false,
    avatarSmall: "",
    avatarLarge: "",
    avatarRev: 0,
    nowMs: Date.now(),
    clients: [],
    cooldownUntil: 0
  };
}

function normalizeClients(raw: unknown): ClientListenDetail[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const list: ClientListenDetail[] = [];
  for (const item of raw) {
    if (item === null || typeof item !== "object" || Array.isArray(item)) {
      continue;
    }
    const one = item as Record<string, unknown>;
    if (one.client !== "quick_app" && one.client !== "site") {
      continue;
    }
    const total = Number(one.totalSeconds);
    const day = Number(one.daySeconds);
    list.push({
      client: one.client,
      totalSeconds: Number.isFinite(total) && total > 0 ? Math.floor(total) : 0,
      daySeconds: Number.isFinite(day) && day > 0 ? Math.floor(day) : 0
    });
  }
  return list;
}

function sumClientSeconds(list: ClientListenDetail[]): number {
  let sum = 0;
  for (const one of list) {
    sum += one.totalSeconds;
  }
  return sum;
}

function normalizeAccount(raw: unknown): AccountRecord {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return emptyAccount();
  }
  const one = raw as Record<string, unknown>;
  return {
    email: typeof one.email === "string" ? one.email : "",
    loginAt: typeof one.loginAt === "number" && Number.isFinite(one.loginAt) ? one.loginAt : 0,
    sign: typeof one.sign === "string" ? one.sign : "",
    sessionKey: typeof one.sessionKey === "string" ? one.sessionKey : ""
  };
}

function normalizeListen(raw: unknown): ListenState {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return emptyListen();
  }
  const one = raw as Record<string, unknown>;
  const total = Number(one.totalSeconds);
  const pending = Number(one.pendingSeconds);
  return {
    totalSeconds: Number.isFinite(total) && total > 0 ? Math.floor(total) : 0,
    pendingSeconds: Number.isFinite(pending) && pending > 0 ? Math.floor(pending) : 0
  };
}

/* 用户系统管理: 由 useApp 单例持有, 状态变化通知订阅者 */
export class UserService {
  state: UserState;
  private listeners = new Set<() => void>();
  private hintTimer: number | null = null;
  private clockTimer: number | null = null;
  private signedChecked = "";

  constructor() {
    const account = normalizeAccount(readJson<unknown>(STORAGE_KEYS.account, null));
    const listen = normalizeListen(readJson<unknown>(STORAGE_KEYS.listenState, null));
    this.state = {
      account,
      listen,
      ui: emptyUi(),
      signOk: false,
      loggedIn: false,
      qqNumber: qqNumberOf(account.email),
      expireAt: account.loginAt > 0 ? account.loginAt + LOGIN_KEEP_DAYS * 86400000 : 0,
      resendLeftSeconds: 0
    };
    if (typeof window !== "undefined") {
      this.startClock();
      void this.refresh();
    }
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  private patch(part: Partial<UserState>): void {
    this.state = { ...this.state, ...part };
    this.recompute();
    for (const fn of this.listeners) {
      fn();
    }
  }

  private recompute(): void {
    const { account, ui } = this.state;
    const expireAt = account.loginAt > 0 ? account.loginAt + LOGIN_KEEP_DAYS * 86400000 : 0;
    const qqNumber = qqNumberOf(account.email);
    const resendLeftSeconds = ui.resendAt > ui.nowMs ? Math.ceil((ui.resendAt - ui.nowMs) / 1000) : 0;
    const cooldown = Math.max(0, ui.cooldownUntil);
    const loggedIn = account.email !== "" && account.loginAt > 0 && this.state.signOk
      && account.sessionKey !== "" && ui.nowMs < expireAt && cooldown === 0;
    this.state = { ...this.state, expireAt, qqNumber, resendLeftSeconds, loggedIn };
  }

  private startClock(): void {
    if (this.clockTimer !== null) {
      return;
    }
    this.clockTimer = window.setInterval(() => {
      const now = Date.now();
      this.setUi({ nowMs: now });
    }, 1000);
  }

  private setCooldownUntil(raw: unknown): void {
    const until = Number(raw);
    const value = Number.isFinite(until) && until > Date.now() ? Math.floor(until) : 0;
    if (value !== this.state.ui.cooldownUntil) {
      this.setUi({ cooldownUntil: value });
    }
  }

  private setUi(part: Partial<UserUiState>): void {
    this.patch({ ui: { ...this.state.ui, ...part } });
  }

  setHint(isError: boolean, text: string): void {
    if (this.hintTimer !== null) {
      window.clearTimeout(this.hintTimer);
      this.hintTimer = null;
    }
    this.setUi({ hint: text, hintError: isError });
    if (text !== "" && typeof window !== "undefined") {
      this.hintTimer = window.setTimeout(() => {
        this.hintTimer = null;
        this.setUi({ hint: "", hintError: false });
      }, 5000);
    }
  }

  messageOf(status: number, body: Record<string, unknown> | null): string {
    if (body !== null && typeof body.message === "string" && body.message !== "") {
      return body.message;
    }
    if (status === 0) {
      return "网络连接失败, 请重试";
    }
    if (status === 401) {
      return "客户端密钥无效, 请更新应用";
    }
    if (status >= 500) {
      return "服务器暂时不可用, 请稍后再试";
    }
    return "请求失败, 请重试";
  }

  private saveAccount(account: AccountRecord): void {
    this.patch({ account });
    writeJson(STORAGE_KEYS.account, account);
  }

  private saveListen(listen: ListenState): void {
    this.patch({ listen });
    writeJson(STORAGE_KEYS.listenState, listen);
  }

  clearAccountLocally(hint: string): void {
    this.saveAccount(emptyAccount());
    this.setUi({
      codeSent: false,
      codeSentTo: "",
      resendAt: 0,
      clients: [],
      cooldownUntil: 0,
      avatarSmall: "",
      avatarLarge: "",
      nowMs: Date.now()
    });
    this.setHint(true, hint);
  }

  private handleProtocolMismatch(result: ApiResult): boolean {
    if (!result.protocolMismatch) {
      return false;
    }
    this.setHint(true, protocolMismatchMessage(result));
    return true;
  }

  /* 启动与进入用户页时复核: 先校签名, 再判保留期, 有效则补头像 */
  async refresh(): Promise<boolean> {
    const account = this.state.account;
    if (account.email === "") {
      this.patch({ signOk: false });
      return false;
    }
    const signature = this.signedChecked;
    const ok = signature === this.signFingerprint(account)
      ? this.state.signOk
      : await verifyLoginSign(account.email, account.loginAt, account.sign);
    this.signedChecked = this.signFingerprint(account);
    if (!ok) {
      this.clearAccountLocally("登录状态已失效, 请重新登录");
      this.patch({ signOk: false });
      return false;
    }
    this.patch({ signOk: true });
    const now = Date.now();
    if (now >= this.state.expireAt) {
      this.clearAccountLocally("登录已过期, 请重新登录");
      return false;
    }
    this.setUi({ nowMs: now });
    void this.requestAvatars(false);
    return true;
  }

  private signFingerprint(account: AccountRecord): string {
    return account.email + "|" + String(account.loginAt) + "|" + account.sign;
  }

  async sendCode(rawEmail: string): Promise<boolean> {
    if (this.state.ui.phase !== 0) {
      return false;
    }
    const email = normalizeEmail(rawEmail);
    if (!isMailValid(email)) {
      this.setHint(true, "邮箱地址格式不正确");
      return false;
    }
    const was = this.state.ui;
    const now = Date.now();
    this.setUi({
      phase: 1,
      codeSent: true,
      codeSentTo: email,
      resendAt: now + RESEND_FALLBACK_SECONDS * 1000,
      nowMs: now,
      hint: "",
      hintError: false
    });
    const result = await requestUserApi("POST", "code/send", { email }, "", "interactive");
    if (this.state.ui.phase !== 1 as number) {
      return false;
    }
    this.setUi({ phase: 0, nowMs: Date.now() });
    if (result.aborted) {
      return false;
    }
    if (!result.sent) {
      this.setUi({ codeSent: was.codeSent, codeSentTo: was.codeSentTo, resendAt: was.resendAt });
      this.setHint(true, "网络连接失败, 请重试");
      return false;
    }
    if (this.handleProtocolMismatch(result)) {
      this.setUi({ codeSent: was.codeSent, codeSentTo: was.codeSentTo, resendAt: was.resendAt });
      return false;
    }
    if (result.status >= 200 && result.status < 300 && result.body?.ok === true) {
      const cool = typeof result.body.cooldown === "number" ? result.body.cooldown : RESEND_FALLBACK_SECONDS;
      this.setUi({ codeSent: true, codeSentTo: email, resendAt: Date.now() + cool * 1000 });
      this.setHint(false, typeof result.body.message === "string" ? result.body.message : "验证码已发送");
      return true;
    }
    this.setUi({ codeSent: was.codeSent, codeSentTo: was.codeSentTo, resendAt: was.resendAt });
    this.setHint(true, this.messageOf(result.status, result.body));
    return false;
  }

  async verifyCode(rawEmail: string, rawCode: string): Promise<boolean> {
    if (this.state.ui.phase !== 0) {
      return false;
    }
    const email = normalizeEmail(rawEmail);
    const code = String(rawCode ?? "").trim();
    if (!isMailValid(email)) {
      this.setHint(true, "邮箱地址格式不正确");
      return false;
    }
    if (!CODE_PATTERN.test(code)) {
      this.setHint(true, "验证码为六位数字");
      return false;
    }
    this.setUi({ phase: 2, hint: "", hintError: false });
    const result = await requestUserApi("POST", "code/verify", { email, code }, "", "interactive");
    if (this.state.ui.phase !== 2 as number) {
      return false;
    }
    this.setUi({ phase: 0, nowMs: Date.now() });
    if (result.aborted) {
      return false;
    }
    if (!result.sent) {
      this.setHint(true, "网络连接失败, 请重试");
      return false;
    }
    if (this.handleProtocolMismatch(result)) {
      return false;
    }
    const body = result.body;
    if (result.status < 200 || result.status >= 300 || body === null || body.ok !== true
        || typeof body.email !== "string" || typeof body.issuedAt !== "number"
        || typeof body.sign !== "string" || typeof body.sessionKey !== "string" || body.sessionKey === "") {
      this.setHint(true, this.messageOf(result.status, body));
      return false;
    }
    if (body.client !== undefined && body.client !== "site") {
      this.setHint(true, "登录失败, 请重试");
      return false;
    }
    if (!(await verifyLoginSign(body.email, body.issuedAt, body.sign))) {
      this.setHint(true, "登录失败, 请重试");
      return false;
    }
    const account: AccountRecord = {
      email: body.email,
      loginAt: body.issuedAt,
      sign: body.sign,
      sessionKey: body.sessionKey
    };
    this.saveAccount(account);
    this.patch({ signOk: true });
    this.setUi({ codeSent: false, codeSentTo: "", resendAt: 0, clients: [], cooldownUntil: 0, nowMs: Date.now() });
    this.setHint(false, "登录成功");
    void this.requestAvatars(true);
    void this.requestProfile();
    return true;
  }

  async logout(): Promise<void> {
    const email = this.state.account.email;
    const key = this.state.account.sessionKey;
    if (email === "") {
      return;
    }
    if (key !== "") {
      void requestUserApi("POST", "user/logout", {}, key, "interactive");
    }
    this.saveAccount(emptyAccount());
    this.patch({ signOk: false });
    this.setUi({ codeSent: false, codeSentTo: "", resendAt: 0, clients: [], cooldownUntil: 0, nowMs: Date.now() });
    this.setHint(false, "已退出登录");
  }

  async requestProfile(): Promise<void> {
    const key = this.state.account.sessionKey;
    if (!this.state.loggedIn || key === "") {
      return;
    }
    const result = await requestUserApi("GET", "user/profile", null, key, "interactive");
    if (!result.sent) {
      return;
    }
    if (this.handleProtocolMismatch(result)) {
      return;
    }
    if (result.status === 401) {
      this.clearAccountLocally("登录状态已失效, 请重新登录");
      return;
    }
    if (result.status >= 200 && result.status < 300 && result.body?.ok === true
        && (typeof result.body.totalSeconds === "number" || Array.isArray(result.body.clients))) {
      const clients = normalizeClients(result.body.clients);
      const total = clients.length > 0
        ? sumClientSeconds(clients)
        : typeof result.body.totalSeconds === "number" ? result.body.totalSeconds : 0;
      this.setListenTotalSeconds(total, clients);
    }
  }

  setListenTotalSeconds(seconds: number, clients?: ClientListenDetail[]): void {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const nextClients = clients ?? this.state.ui.clients;
    if (total === this.state.listen.totalSeconds && nextClients === this.state.ui.clients) {
      return;
    }
    this.saveListen({ ...this.state.listen, totalSeconds: total });
    this.setUi({ clients: nextClients });
  }

  /* 上报一段听歌秒数: 仅确认未送达或明确拒绝时暂存待补报, 被中止时本段不计入 */
  async reportListenSeconds(seconds: number): Promise<void> {
    const chunk = Math.max(0, Math.floor(Number(seconds) || 0));
    const key = this.state.account.sessionKey;
    if (chunk <= 0 || !this.state.loggedIn || key === "") {
      return;
    }
    const carry = this.state.listen.pendingSeconds;
    const result = await requestUserApi("POST", "user/listen", { seconds: chunk + carry }, key, "quiet");
    if (result.aborted || !result.sent) {
      this.saveListen({ ...this.state.listen, pendingSeconds: carry + chunk });
      return;
    }
    if (this.handleProtocolMismatch(result)) {
      return;
    }
    if (result.status === 401) {
      this.clearAccountLocally("登录状态已失效, 请重新登录");
      return;
    }
    if (result.status === 429 && result.body?.code === "listen_cooldown") {
      const until = Number(result.body.cooldownUntil);
      this.setCooldownUntil(until);
      return;
    }
    if (result.status < 200 || result.status >= 300 || result.body?.ok !== true) {
      this.saveListen({ ...this.state.listen, pendingSeconds: carry + chunk });
      return;
    }
    const clients = normalizeClients(result.body.clients);
    const total = clients.length > 0
      ? sumClientSeconds(clients)
      : typeof result.body.totalSeconds === "number" ? Math.max(0, Math.floor(result.body.totalSeconds)) : this.state.listen.totalSeconds;
    const listen: ListenState = {
      totalSeconds: total,
      pendingSeconds: 0
    };
    this.saveListen(listen);
    this.setUi({ clients });
    const reason = result.body.cooldownReason;
    const until = Number(result.body.cooldownUntil);
    if ((reason === "daily_cap" || result.body.dailyReached === true)
        && Number.isFinite(until) && until > Date.now()) {
      this.setCooldownUntil(until);
    } else if (this.state.ui.cooldownUntil > 0 && Date.now() >= this.state.ui.cooldownUntil) {
      this.setCooldownUntil(0);
    }
  }

  /* QQ 头像: 仅纯数字 QQ 邮箱取两档, 网页端用 Cache Storage 缓存, 退出不删 */
  async requestAvatars(force: boolean): Promise<void> {
    const qq = this.state.qqNumber;
    if (qq === "" || !this.state.loggedIn || typeof globalThis.caches === "undefined") {
      if (qq === "") {
        this.setUi({ avatarSmall: "", avatarLarge: "" });
      }
      return;
    }
    const specs = [
      { spec: AVATAR_SPEC_SMALL, field: "avatarSmall" as const },
      { spec: AVATAR_SPEC_LARGE, field: "avatarLarge" as const }
    ];
    for (const item of specs) {
      const cacheKey = "https://cm.local/avatars/" + qq + "_" + String(item.spec) + ".jpg";
      try {
        const cache = await globalThis.caches.open(AVATAR_CACHE);
        let hit = force ? undefined : await cache.match(cacheKey);
        if (hit === undefined) {
          const response = await fetch(avatarUrlOf(qq, item.spec), { credentials: "omit", cache: "no-store" });
          if (!response.ok) {
            continue;
          }
          await cache.put(cacheKey, response.clone());
          hit = response;
        }
        const blob = await hit.blob();
        if (blob.size === 0) {
          continue;
        }
        const url = URL.createObjectURL(blob);
        if (this.state.qqNumber !== qq) {
          URL.revokeObjectURL(url);
          continue;
        }
        const rev = this.state.ui.avatarRev + 1;
        this.setUi({ [item.field]: url + "?v=" + String(rev), avatarRev: rev });
      } catch {
        /* 头像拉取失败不影响登录态 */
      }
    }
  }

  avatarSource(spec: number): string {
    const one = spec === AVATAR_SPEC_SMALL ? this.state.ui.avatarSmall : this.state.ui.avatarLarge;
    return one === "" ? withBasePath("/favicon.png") : one;
  }

  levelOf(totalSeconds: number): number {
    return levelOf(totalSeconds);
  }
}

export const userServiceSingleton = new UserService();
