/* 用户接口请求: 统一附加客户端密钥, 协议版本与可选登录状态秘钥, 校验响应头协议版本 */
import { userApiUrls, apiConfig } from "./userApiConfig";

export type ApiResult = {
  sent: boolean;
  status: number;
  body: Record<string, unknown> | null;
  aborted: boolean;
  protocolMismatch: boolean;
  serverProtocolVersion: number | null;
  mismatchReason: "missing" | "mismatch" | "";
};

const REPLY_TIMEOUT_MS = 12000;
const interactive = { controller: null as AbortController | null };
const quiet = { controller: null as AbortController | null };
const PROTOCOL_HEADER = "X-Protocol-Version";

function emptyResult(sent: boolean, status: number, aborted: boolean): ApiResult {
  return { sent, status, body: null, aborted, protocolMismatch: false, serverProtocolVersion: null, mismatchReason: "" };
}

function parseProtocolVersion(raw: string | null): number | null {
  if (raw === null) {
    return null;
  }
  const text = raw.trim();
  if (!/^[0-9]+$/.test(text)) {
    return null;
  }
  const n = Number(text);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export function protocolMismatchMessage(result: ApiResult): string {
  if (!result.protocolMismatch) {
    return "";
  }
  if (result.mismatchReason === "missing") {
    return "通信协议版本响应头缺失, 服务端过旧或部署不完整, 请更新服务端或稍后重试";
  }
  const local = String(apiConfig.protocolVersion);
  const remote = result.serverProtocolVersion === null ? "未知" : String(result.serverProtocolVersion);
  if (result.status === 409 && (result.body?.code === "protocol_too_new" || result.body?.code === "protocol_unsupported")) {
    return "通信协议版本不一致(本地 " + local + ", 服务端 " + remote + "), 请更新网页客户端后重试";
  }
  return "通信协议版本不一致(本地 " + local + ", 服务端 " + remote + "), 请更新网页客户端或服务端后重试";
}

function abortSlot(slot: { controller: AbortController | null }, done?: (res: ApiResult) => void): void {
  const old = slot.controller;
  if (old === null) {
    return;
  }
  slot.controller = null;
  old.abort();
  if (done !== undefined) {
    done(emptyResult(false, 0, true));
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
  let response: Response | null = null;
  try {
    const headers: Record<string, string> = {
      "X-Client-Secret": apiConfig.clientSecret,
      [PROTOCOL_HEADER]: String(apiConfig.protocolVersion)
    };
    if (sessionKey !== "") {
      headers["X-Session-Key"] = sessionKey;
    }
    if (method === "POST") {
      headers["Content-Type"] = "application/json";
    }
    const urls = userApiUrls(path);
    let lastError: unknown = null;
    for (let i = 0; i < urls.length; i += 1) {
      try {
        response = await fetch(urls[i], {
          method,
          headers,
          body: method === "POST" ? JSON.stringify(payload ?? {}) : undefined,
          credentials: "omit",
          cache: "no-store",
          signal: controller.signal
        });
        break;
      } catch (error) {
        if (controller.signal.aborted) {
          throw error;
        }
        lastError = error;
      }
    }
    if (response === null) {
      throw (lastError ?? new Error("no response"));
    }

    let body: Record<string, unknown> | null = null;
    try {
      const parsed: unknown = await response.json();
      if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
        body = parsed as Record<string, unknown>;
      }
    } catch {
      body = null;
    }
    const headerVersion = parseProtocolVersion(response.headers.get(PROTOCOL_HEADER));
    const rawBodyVersion = body?.serverProtocolVersion;
    const bodyVersion = typeof rawBodyVersion === "number" || typeof rawBodyVersion === "string"
      ? parseProtocolVersion(String(rawBodyVersion))
      : null;
    const serverProtocolVersion = headerVersion ?? bodyVersion;
    const mismatch = headerVersion === null || headerVersion !== apiConfig.protocolVersion;
    const mismatchReason = headerVersion === null ? "missing" : mismatch ? "mismatch" : "";
    return {
      sent: true,
      status: response.status,
      body,
      aborted: false,
      protocolMismatch: mismatch,
      serverProtocolVersion,
      mismatchReason
    };
  } catch {
    const aborted = controller.signal.aborted;
    return emptyResult(false, 0, aborted);
  } finally {
    window.clearTimeout(timer);
    if (slot.controller === controller) {
      slot.controller = null;
    }
  }
}
