/* 格式化工具: 时长文本, 供播放栏与歌词页共用 */

export function int2mmss(seconds: number): string {
  const n = Math.floor(seconds);
  if (!(n > 0)) {
    return "00:00";
  }
  const ss = n % 60;
  const mm = Math.floor(n / 60);
  return String(mm).padStart(2, "0") + ":" + String(ss).padStart(2, "0");
}

/* 小数秒同样按 mm:ss 输出, 歌词跳转行使用 */
export function mmss(seconds: number): string {
  return int2mmss(seconds);
}

/* 字节数转带单位的可读文本, 保留两位小数, 非正数视为未知 */
export function fileSize2text(bytes: number): string {
  if (!(bytes > 0)) {
    return "--";
  }
  const units = ["B", "KB", "MB", "GB", "TB"];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v = v / 1024;
    i += 1;
  }
  return i === 0 ? String(bytes) + " B" : v.toFixed(2) + " " + units[i];
}