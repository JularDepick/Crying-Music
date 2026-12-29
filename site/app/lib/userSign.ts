/* 登录凭证签名复核: 与服务端 loginSignOf 同口径, 浏览器在安全上下文下计算 */
import { apiConfig } from "./userApiConfig";

export async function verifyLoginSign(
  email: string,
  issuedAt: number,
  sign: string
): Promise<boolean> {
  if (email === "" || !(issuedAt > 0) || sign === "") {
    return false;
  }
  if (typeof crypto === "undefined" || crypto.subtle === undefined) {
    return false;
  }
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(apiConfig.clientSecret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"]
    );
    const message = "login|site|" + email + "|" + String(issuedAt);
    const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
    const bytes = new Uint8Array(digest);
    let hex = "";
    for (const one of bytes) {
      hex += one.toString(16).padStart(2, "0");
    }
    return hex === sign.toLowerCase();
  } catch {
    return false;
  }
}

/* 累计听歌秒数换算等级: 与服务端 levelOf 同一套公式 */
export function levelOf(totalSeconds: number): number {
  const sec = Math.floor(Number(totalSeconds));
  if (!(sec > 0)) {
    return 0;
  }
  const t = sec / 18000;
  const level = Math.floor(55.5 * Math.log(t / 72.2 + 1));
  if (level < 0) {
    return 0;
  }
  return level > 100 ? 100 : level;
}

const LEVEL_ICON_STEPS = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];

export function levelIconOf(level: number): string {
  let n = Math.floor(Number(level));
  if (!(n > 0)) {
    n = 1;
  }
  for (let i = 0; i < LEVEL_ICON_STEPS.length; i += 1) {
    if (n <= LEVEL_ICON_STEPS[i]) {
      return "vip/vip" + String(i + 1);
    }
  }
  return "vip/vip" + String(LEVEL_ICON_STEPS.length);
}

/* 累计听歌只精确到分钟: 整小时省略 0 分, 零时为 0 分钟 */
export function listenStamp(totalSeconds: number): string {
  const sec = Math.floor(Number(totalSeconds));
  if (!(sec > 0)) {
    return "0 分钟";
  }
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 0 && m > 0) {
    return String(h) + " 小时 " + String(m) + " 分";
  }
  if (h > 0) {
    return String(h) + " 小时";
  }
  return String(m) + " 分钟";
}
