/* 歌词解析: 按 docs/v0.1.0-歌词页机制与规范.md 的口径移植
 * 元信息标签行整行剥掉, 一行多时间戳拆成多条, 无时间戳的行保留为普通文本;
 * 增强歌词的行内 <mm:ss.xx> 标记切成词级片段 */

export interface LyricWord {
  t: number;
  text: string;
}

export interface LyricLine {
  t: number;
  text: string;
  head: string;
  words: LyricWord[];
  headLength: number;
}

const STAMP_RE = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
const WORD_RE = /<(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?>/g;

function stampSeconds(m: RegExpExecArray): number {
  const frac = m[3] === undefined ? 0 : Number("0." + m[3]);
  return Number(m[1]) * 60 + Number(m[2]) + frac;
}

function parseWords(raw: string, enhanced: boolean): { head: string; text: string; words: LyricWord[]; headLength: number } {
  if (!enhanced) {
    /* 关闭增强时词级标记只被剥掉, 不参与着色 */
    return { head: "", text: raw.replace(WORD_RE, "").trim(), words: [], headLength: 0 };
  }
  WORD_RE.lastIndex = 0;
  const marks: { start: number; end: number; t: number }[] = [];
  let m = WORD_RE.exec(raw);
  while (m !== null) {
    marks.push({ start: m.index, end: m.index + m[0].length, t: stampSeconds(m) });
    m = WORD_RE.exec(raw);
  }
  if (marks.length === 0) {
    return { head: "", text: raw.trim(), words: [], headLength: 0 };
  }
  const headRaw = raw.substring(0, marks[0].start);
  const words: LyricWord[] = [];
  let plain = "";
  for (let i = 0; i < marks.length; i += 1) {
    const from = marks[i].end;
    const to = i + 1 < marks.length ? marks[i + 1].start : raw.length;
    const seg = raw.substring(from, to);
    if (seg === "") {
      continue;
    }
    words.push({ t: marks[i].t, text: seg });
    plain += seg;
  }
  const full = headRaw + plain;
  const trimmed = full.trim();
  const lead = full.length - full.replace(/^\s+/, "").length;
  return {
    head: headRaw.trim(),
    text: trimmed,
    words,
    headLength: Math.max(0, headRaw.length - lead)
  };
}

export function parseLyrics(text: string, enhanced: boolean): LyricLine[] {
  const out: LyricLine[] = [];
  if (!text) {
    return out;
  }
  const rows = String(text).split(/\r?\n/);
  for (const row of rows) {
    const line = row.replace(/\[[A-Za-z_]+:[^\]]*\]/g, "");
    if (line.trim() === "") {
      continue;
    }
    const stamps: number[] = [];
    STAMP_RE.lastIndex = 0;
    let m = STAMP_RE.exec(line);
    while (m !== null) {
      stamps.push(stampSeconds(m));
      m = STAMP_RE.exec(line);
    }
    const body = parseWords(line.replace(STAMP_RE, ""), enhanced);
    if (body.text === "") {
      continue;
    }
    if (stamps.length === 0) {
      out.push({ t: -1, text: body.text, head: body.head, words: body.words, headLength: body.headLength });
      continue;
    }
    for (const t of stamps) {
      out.push({ t, text: body.text, head: body.head, words: body.words, headLength: body.headLength });
    }
  }
  const timed = out.filter((one) => one.t >= 0).sort((a, b) => a.t - b.t);
  const rest = out.filter((one) => one.t < 0);
  return timed.length > 0 ? timed.concat(rest) : out;
}

/* 当前行: 最后一个时间戳不晚于播放位置的行, 遇到无时间戳的行即停 */
export function lineIndexAt(lines: LyricLine[], sec: number): number {
  let idx = -1;
  for (let i = 0; i < lines.length; i += 1) {
    const t = lines[i].t;
    if (t < 0 || t > sec) {
      break;
    }
    idx = i;
  }
  return idx;
}

export function wordIndexAt(line: LyricLine | null, sec: number): number {
  if (line === null || line.words.length === 0) {
    return -1;
  }
  let idx = -1;
  for (let i = 0; i < line.words.length; i += 1) {
    if (line.words[i].t > sec) {
      break;
    }
    idx = i;
  }
  return idx;
}

export interface WordProgress {
  index: number;
  progress: number;
}

/* 当前词的着色进度: 窗口取该词起点到下一个词的起点, 末词取到下一行开始,
 * 窗口再按 lyricsWordMaxSpanMs 截断, 因此行间空档大时不会一直拖着不满 */
export function wordProgressAt(lines: LyricLine[], lineIndex: number, sec: number, capMs: number): WordProgress {
  if (lineIndex < 0 || lineIndex >= lines.length) {
    return { index: -1, progress: 0 };
  }
  const line = lines[lineIndex];
  if (line.words.length === 0) {
    return { index: -1, progress: 0 };
  }
  const idx = wordIndexAt(line, sec);
  if (idx < 0) {
    return { index: -1, progress: 0 };
  }
  const start = line.words[idx].t;
  let next = start;
  if (idx + 1 < line.words.length) {
    next = line.words[idx + 1].t;
  } else {
    for (let i = lineIndex + 1; i < lines.length; i += 1) {
      if (lines[i].t >= 0) {
        next = lines[i].t;
        break;
      }
    }
    if (next <= start) {
      next = start + capMs / 1000;
    }
  }
  const span = Math.max(0.001, Math.min(next - start, capMs / 1000));
  return { index: idx, progress: Math.max(0, Math.min(1, (sec - start) / span)) };
}

/* 歌词缓存里可用的判定: 至少一处 [分:秒] 时间标签且不是 HTML 或 JSON */
export function lyricsTextUsable(text: string): boolean {
  const t = String(text ?? "").trim();
  if (t === "") {
    return false;
  }
  /* 只排除 HTML 与 JSON: 歌词本身以 [分:秒] 或 [ti:] 这类标签开头, 不能按 "[ 开头" 判废 */
  if (/^\s*[<{]/.test(t)) {
    return false;
  }
  if (/^\s*\[\s*[{"]/.test(t)) {
    return false;
  }
  if (/<html|<!doctype/i.test(t)) {
    return false;
  }
  return /\[\d{1,3}:\d{1,2}/.test(t);
}