/* 用户接口请求: 统一附加客户端密钥与可选登录状态秘钥, 分交互与后台两条通道 */
import { userApiUrl, apiConfig } from "./userApiConfig";

export type ApiResult = {
  sent: boolean;
  status: number;
  body: Record<string, unknown> | null;
  aborted: boolean;
};

const REPLY_TIMEOUT_MS = 12000;
const interactive = { controller: null as AbortController | null };
const quiet = { controller: null as AbortController | null };

function abortSlot(slot: { controller: AbortController | null }, done?: (res: ApiResult) => void): void {
  const old = slot.controller;
  if (old === null) {
    return;
  }
  slot.controller = null;
  old.abort();
  if (done !== undefined) {
    done({ sent: false, status: 0, body: null, aborted: true });
  }
}

export function cancelUserRequests(): void {
  abortSlot(interactive);
  abortSlot(quiet);
}

/* 发一次请求: channel 为 quiet 时走后台通道, 不带登录态的接口不传 sessionKey */
export async function requestUserApi(
  method: "GET" | "POST",
  path: string,
  payload: Record<string, unknown> | null,
  sessionKey: string,
  channel: "interactive" | "quiet" = "interactive"
): Promise<ApiResult> {
  const slot = channel === "quiet" ? quiet : interactive;
  abortSlot(slot);
  const controller = new AbortController();
  slot.controller = controller;
  const timer = window.setTimeout(() => {
    if (slot.controller === controller) {
      slot.controller = null;
      controller.abort();
    }
  }, REPLY_TIMEOUT_MS);
  try {
    const headers: Record<string, string> = { "X-Client-Secret": apiConfig.clientSecret };
    if (sessionKey !== "") {
      headers["X-Session-Key"] = sessionKey;
    }
    if (method === "POST") {
      headers["Content-Type"] = "application/json";
    }
    const response = await fetch(userApiUrl(path), {
      method,
      headers,
      body: method === "POST" ? JSON.stringify(payload ?? {}) : undefined,
      credentials: "omit",
      cache: "no-store",
      signal: controller.signal
    });
    let body: Record<string, unknown> | null = null;
    try {
      const parsed: unknown = await response.json();
      if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
        body = parsed as Record<string, unknown>;
      }
    } catch {
      body = null;
    }
    return { sent: true, status: response.status, body, aborted: false };
  } catch {
    const aborted = controller.signal.aborted;
    return { sent: false, status: 0, body: null, aborted };
  } finally {
    window.clearTimeout(timer);
    if (slot.controller === controller) {
      slot.controller = null;
    }
  }
}
