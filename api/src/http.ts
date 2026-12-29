/* 泣水音乐 验证码服务: HTTP 基础设施
 * 作者: JularDepick (https://github.com/JularDepick)
 *
 * 不引入 Web 框架: 需要的只是 JSON 收发, 请求体上限, 协议版本头与客户端地址.
 */
import type { IncomingMessage, ServerResponse } from "node:http";

/* 统一的错误码: 客户端按 code 分支, message 只用于直接显示 */
export type ApiErrorCode =
    | "unauthorized"
    | "bad_request"
    | "invalid_email"
    | "invalid_code"
    | "cooldown"
    | "daily_limit"
    | "no_code"
    | "expired"
    | "attempts_exceeded"
    | "bad_code"
    | "smtp_failed"
    | "session_required"
    | "session_expired"
    | "session_client_mismatch"
    | "protocol_too_new"
    | "protocol_unsupported"
    | "listen_cooldown"
    | "internal_error";

/* 回一份 JSON: 一律带 ok 字段与协议版本响应头, 失败时另有 code 与 message */
export function replyJson(res: ServerResponse, status: number, payload: Record<string, unknown>,
                          protocolVersion: number): void {
    const body = Buffer.from(JSON.stringify(payload), "utf8");
    res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Length": String(body.length),
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, X-Client-Secret, X-Session-Key, X-Protocol-Version",
        "Access-Control-Expose-Headers": "X-Protocol-Version",
        "X-Protocol-Version": String(protocolVersion),
        "Cache-Control": "no-store"
    });
    res.end(body);
}

/* 预检请求: 浏览器跨域带自定义头前先问一次, 按固定白名单放行 */
export function replyPreflight(res: ServerResponse, protocolVersion: number): void {
    res.writeHead(204, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, X-Client-Secret, X-Session-Key, X-Protocol-Version",
        "Access-Control-Expose-Headers": "X-Protocol-Version",
        "X-Protocol-Version": String(protocolVersion),
        "Access-Control-Max-Age": "600",
        "Cache-Control": "no-store"
    });
    res.end();
}

/* 回一份错误: 失败响应只有三种字段与协议版本响应头 */
export function replyError(res: ServerResponse, status: number,
                           code: ApiErrorCode, message: string,
                           extra: Record<string, unknown>,
                           protocolVersion: number): void {
    const payload: Record<string, unknown> = { ok: false, code: code, message: message };
    for (const key of Object.keys(extra)) {
        payload[key] = extra[key];
    }
    replyJson(res, status, payload, protocolVersion);
}

/* 读取请求头里的协议版本: 缺项按老客户端版本 1 处理, 无法解析的整数返回 null */
export function protocolVersionOf(req: IncomingMessage): number | null {
    const raw = headerOf(req, "x-protocol-version").trim();
    if (raw === "") {
        return 1;
    }
    if (/^[0-9]+$/.test(raw) === false) {
        return null;
    }
    const n = Number.parseInt(raw, 10);
    return (Number.isSafeInteger(n) ? n : null);
}

/* 校验协议版本: 高于服务端回 409 protocol_too_new, 低于最低支持版本回 409 protocol_unsupported */
export function checkProtocolVersion(req: IncomingMessage, res: ServerResponse,
                                     serverVersion: number, minVersion: number): boolean {
    const version = protocolVersionOf(req);
    if (version === null) {
        replyError(res, 409, "protocol_too_new",
                   "通信协议版本不一致, 请更新客户端后重试",
                   { serverProtocolVersion: serverVersion }, version ?? serverVersion);
        return false;
    }
    if (version > serverVersion) {
        replyError(res, 409, "protocol_too_new",
                   "通信协议版本不一致, 请更新客户端后重试",
                   { serverProtocolVersion: serverVersion }, version);
        return false;
    }
    if (version < minVersion) {
        replyError(res, 409, "protocol_unsupported",
                   "通信协议版本过低且已不再支持, 请更新客户端后重试",
                   { serverProtocolVersion: serverVersion }, version);
        return false;
    }
    return true;
}

/* 读请求体: 超过上限立即失败, 不把大包读进内存 */
export async function readJsonBody(req: IncomingMessage, limit: number): Promise<unknown> {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
        const part = chunk as Buffer;
        size += part.length;
        if (size > limit) {
            throw new Error("请求体过大");
        }
        chunks.push(part);
    }
    if (size === 0) {
        throw new Error("请求体为空");
    }
    const text = Buffer.concat(chunks).toString("utf8");
    return JSON.parse(text);
}

/* 客户端地址: 反向代理在前面时取 X-Forwarded-For 的第一段 */
export function clientIpOf(req: IncomingMessage): string {
    const header = req.headers["x-forwarded-for"];
    const raw = (Array.isArray(header) ? header[0] : header);
    if (typeof raw === "string" && raw !== "") {
        const first = raw.split(",")[0];
        if (first !== undefined) {
            return first.trim();
        }
    }
    return req.socket.remoteAddress ?? "";
}

/* 取请求头里的单值 */
export function headerOf(req: IncomingMessage, name: string): string {
    const raw = req.headers[name.toLowerCase()];
    if (Array.isArray(raw)) {
        return (raw.length > 0 ? raw[0] : "");
    }
    return (raw === undefined ? "" : raw);
}

/* 从 JSON 里取字符串字段: 类型不对或缺失时返回空串 */
export function stringField(payload: unknown, key: string): string {
    if (payload === null || typeof payload !== "object") {
        return "";
    }
    const value = (payload as Record<string, unknown>)[key];
    return (typeof value === "string" ? value : "");
}

/* 取请求头里的秘钥: 登录状态秘钥放在 X-Session-Key 里 */
export function sessionKeyOfHeader(req: IncomingMessage): string {
    return headerOf(req, "x-session-key");
}

/* 按本地时区取日期: 形如 2026-01-01, 每日上限按它汇总 */
export function dayOf(ms: number): string {
    const d = new Date(ms);
    const pad = (n: number): string => (n < 10 ? "0" + String(n) : String(n));
    return String(d.getFullYear()) + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
}

/* 下一自然日零点时刻(毫秒): 按服务端本地时区计算 */
export function nextDayStartOf(ms: number): number {
    const d = new Date(ms);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 0).getTime();
}

/* 时间戳转日志里的可读时间: 一律用本地时区 */
export function stampOf(ms: number): string {
    const d = new Date(ms);
    const pad = (n: number): string => (n < 10 ? "0" + String(n) : String(n));
    return String(d.getFullYear()) + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate())
        + " " + pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds());
}
