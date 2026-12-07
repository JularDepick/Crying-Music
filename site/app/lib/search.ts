/* 搜索匹配: 按 docs/v0.1.0-搜索匹配机制与规范.md 移植,
 * 预处理 (全半角, 去空白, 去标点, 折叠大小写) + 精确与模糊两路召回 + 计分去重排序;
 * 浏览器侧没有简繁映射表, 繁简统一不做处理 */

export interface SearchItem {
  songname: string;
  singer: string;
  path: string;
}

interface Cand {
  name: string;
  singers: string[];
  rawFile: string;
  idx: number;
}

interface Hit {
  idx: number;
  score: number;
  exact: boolean;
  weight: number;
  pos: number;
}

const RECALL_LIMIT = 200;
const MIN_SIMILARITY = 0.6;
const BASE_EXACT = 90;
const WEIGHT_SONG = 10;
const WEIGHT_SINGER = 6;
const WEIGHT_FILE = 2;
const FUZZY_CAP = 99;
const FUZZY_FIELD_MAX = 128;

export function normalizeText(text: string): string {
  let s = String(text ?? "");
  s = s.normalize("NFKC");
  s = s.replace(/[\s\u3000]+/g, "");
  s = s.replace(/[^\p{L}\p{N}\p{M}]/gu, "");
  return s.toLowerCase();
}

function lastSegment(path: string): string {
  let s = String(path ?? "");
  const cut = Math.max(s.lastIndexOf("/"), s.lastIndexOf("\\"));
  if (cut >= 0) {
    s = s.substring(cut + 1);
  }
  try {
    s = decodeURIComponent(s);
  } catch {
    /* 百分号编码不合法时按原样使用 */
  }
  return s;
}

function stripExt(name: string): string {
  const dot = name.lastIndexOf(".");
  if (dot > 0) {
    const ext = name.substring(dot + 1);
    if (/^[0-9A-Za-z]{1,6}$/.test(ext)) {
      return name.substring(0, dot);
    }
  }
  return name;
}

function rawFileOf(path: string): string {
  let s = lastSegment(path);
  s = stripExt(s);
  s = s.replace(/[_./\-\u00b7\s]+/g, " ");
  return s.trim();
}

const SINGER_SEPARATORS = /[\/\\\u3001,;|&+]/;
const CONNECTORS = new Set(["feat", "ft", "featuring", "with", "vs"]);

function singerOf(text: string): string[] {
  const src = String(text ?? "").normalize("NFKC");
  const parts = src.split(SINGER_SEPARATORS);
  const res: string[] = [];
  for (const part of parts) {
    if (part.trim() === "") {
      continue;
    }
    const pieces = part.split(/\s+/);
    let buf: string[] = [];
    const flush = () => {
      if (buf.length > 0) {
        res.push(buf.join(" "));
        buf = [];
      }
    };
    for (const piece of pieces) {
      if (CONNECTORS.has(piece.toLowerCase())) {
        flush();
      } else {
        buf.push(piece);
      }
    }
    flush();
  }
  if (res.length === 0 && src.trim() !== "") {
    res.push(src.trim());
  }
  return res;
}

function maxEditDistance(len: number): number {
  if (len <= 2) {
    return -1;
  }
  if (len <= 6) {
    return 1;
  }
  if (len <= 10) {
    return 2;
  }
  return 3;
}

/* 带上限的编辑距离: 超过上限立即返回上限加一 */
function boundedDistance(a: string, b: string, limit: number): number {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > limit) {
    return limit + 1;
  }
  let prev = new Array<number>(lb + 1);
  let cur = new Array<number>(lb + 1);
  for (let j = 0; j <= lb; j += 1) {
    prev[j] = j;
  }
  for (let i = 1; i <= la; i += 1) {
    cur[0] = i;
    let rowMin = cur[0];
    for (let j = 1; j <= lb; j += 1) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      const v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      cur[j] = v;
      if (v < rowMin) {
        rowMin = v;
      }
    }
    if (rowMin > limit) {
      return limit + 1;
    }
    const tmp = prev;
    prev = cur;
    cur = tmp;
  }
  return prev[lb];
}

/* 单个字段的模糊命中: 枚举窗口取编辑距离最小且相似度达标的一处 */
function fuzzyHit(query: string, field: string, limit: number): { sim: number; pos: number } | null {
  if (field.length > FUZZY_FIELD_MAX) {
    return null;
  }
  let best: { sim: number; pos: number; dist: number } | null = null;
  const minLen = Math.max(1, query.length - limit);
  const maxLen = Math.min(field.length, query.length + limit);
  for (let len = minLen; len <= maxLen; len += 1) {
    for (let start = 0; start + len <= field.length; start += 1) {
      const win = field.substring(start, start + len);
      const dist = boundedDistance(query, win, limit);
      if (dist > limit) {
        continue;
      }
      const sim = 1 - dist / Math.max(query.length, win.length);
      if (sim < MIN_SIMILARITY) {
        continue;
      }
      if (best === null || dist < best.dist || (dist === best.dist && sim > best.sim)) {
        best = { sim, pos: start, dist };
      }
    }
  }
  if (best === null) {
    return null;
  }
  return { sim: best.sim, pos: best.pos };
}

function better(a: Hit, b: Hit): boolean {
  if (a.exact !== b.exact) {
    return a.exact;
  }
  if (a.score !== b.score) {
    return a.score > b.score;
  }
  if (a.weight !== b.weight) {
    return a.weight > b.weight;
  }
  if (a.pos !== b.pos) {
    return a.pos < b.pos;
  }
  return a.idx < b.idx;
}

/* 单条候选的命中: 精确优先于模糊, 多路命中取最高分 */
function hitOf(cand: Cand, query: string, mode: "exact" | "fuzzy", limit: number): Hit | null {
  if (mode === "exact") {
    let best: Hit | null = null;
    const songPos = cand.name.indexOf(query);
    if (songPos >= 0) {
      best = { idx: cand.idx, score: BASE_EXACT + WEIGHT_SONG, exact: true, weight: WEIGHT_SONG, pos: songPos };
    }
    for (const one of cand.singers) {
      const p = one.indexOf(query);
      if (p >= 0) {
        const h: Hit = { idx: cand.idx, score: BASE_EXACT + WEIGHT_SINGER, exact: true, weight: WEIGHT_SINGER, pos: p };
        if (best === null || better(h, best)) {
          best = h;
        }
      }
    }
    const filePos = cand.rawFile.indexOf(query);
    if (filePos >= 0) {
      if (best === null) {
        best = { idx: cand.idx, score: BASE_EXACT + WEIGHT_FILE, exact: true, weight: WEIGHT_FILE, pos: filePos };
      } else {
        best = { ...best, score: best.score + 1 };
      }
    }
    return best;
  }
  let best: Hit | null = null;
  const songF = fuzzyHit(query, cand.name, limit);
  if (songF !== null) {
    best = {
      idx: cand.idx,
      score: Math.min(FUZZY_CAP, Math.round(songF.sim * 100)),
      exact: false,
      weight: WEIGHT_SONG,
      pos: songF.pos
    };
  }
  for (const one of cand.singers) {
    const f = fuzzyHit(query, one, limit);
    if (f === null) {
      continue;
    }
    const h: Hit = {
      idx: cand.idx,
      score: Math.min(FUZZY_CAP, Math.round(f.sim * 100)),
      exact: false,
      weight: WEIGHT_SINGER,
      pos: f.pos
    };
    if (best === null || better(h, best)) {
      best = h;
    }
  }
  return best;
}

function sortHits(list: Hit[]): Hit[] {
  return list.slice().sort((a, b) => (better(a, b) ? -1 : better(b, a) ? 1 : 0));
}

export function searchItems(keyword: string, items: SearchItem[]): SearchItem[] {
  const query = normalizeText(keyword);
  if (query === "") {
    return [];
  }
  const cands: Cand[] = items.map((one, idx) => ({
    name: normalizeText(one.songname),
    singers: singerOf(one.singer).map(normalizeText).filter((s) => s !== ""),
    rawFile: normalizeText(rawFileOf(one.path)),
    idx
  }));
  const dist = maxEditDistance(query.length);
  const exactHits: Hit[] = [];
  const fuzzyHits: Hit[] = [];
  for (const cand of cands) {
    const e = hitOf(cand, query, "exact", dist);
    if (e !== null) {
      exactHits.push(e);
      continue;
    }
    if (dist > 0) {
      const f = hitOf(cand, query, "fuzzy", dist);
      if (f !== null) {
        fuzzyHits.push(f);
      }
    }
  }
  const exactPart = sortHits(exactHits).slice(0, RECALL_LIMIT);
  const fuzzyPart = sortHits(fuzzyHits).slice(0, RECALL_LIMIT);
  const merged = sortHits(exactPart.concat(fuzzyPart)).slice(0, RECALL_LIMIT * 2);
  return merged.map((one) => items[one.idx]);
}