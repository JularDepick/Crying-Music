/* 歌词状态: 文本按当前条目加载, 播放位置以 30fps 推进, 供歌词页取用 */
import { computed, onUnmounted, ref, toValue, watch, type MaybeRefOrGetter, type Ref } from "vue";
import { useApp } from "./useApp";
import { parseLyrics, lineIndexAt, wordProgressAt } from "@/lib/lyrics";
import { online } from "@/lib/online";
import { audioPositionMs } from "@/lib/audio";
import { design } from "@/lib/design";
import type { Entry } from "@/lib/types";
import type { LyricLine as Line } from "@/lib/lyrics";

/* 歌词状态: loading 表示有歌词名但正文未到, empty 表示请求失败或没有可用正文, ready 表示可以渲染 */
export type LyricStatus = "loading" | "empty" | "ready";

export interface LyricState {
  lines: Line[];
  index: number;
  word: number;
  progress: number;
  status: LyricStatus;
  offsetMs: number;
  name: string;
}

/* 歌词状态: 返回单一 ref, 字段与原 React 实现保持一致 */
export function useLyrics(entry: MaybeRefOrGetter<Entry | null>): Ref<LyricState> {
  const { state } = useApp();
  /* 歌词原文: 条目切换时先清空, 拉取失败也只清空, 与原实现一致 */
  const text = ref("");
  /* 歌词状态: 切换条目先回到 loading, 拉取有结果后才落定 empty 或 ready */
  const status = ref<LyricStatus>("loading");
  /* 已拉取的歌词签名: 同一份歌词重复触发时不再重载, 避免闪回加载态 */
  let loadedFor = "";
  /* 帧计数: 每帧自增一次, 由依赖它的 computed 触发重算, 对应原实现的 setTick */
  const tick = ref(0);
  /* 加载轮次号: 条目切换后丢弃上一次未完成的拉取结果, 对应原实现的 alive 标记 */
  let loadToken = 0;
  let timer: number | null = null;

  const lyricsName = computed(() => toValue(entry)?.lyricsName ?? "");
  /* 歌词缓存键: 增强档带 elrc 后缀, 与在线曲库的歌词索引同键 */
  const variant = computed(() =>
    lyricsName.value === "" ? "" : lyricsName.value + (state.value.ui.lyricsEnhanced ? "#elrc" : "#lrc")
  );
  /* 偏移量存在在线曲库索引里: 先读一次曲库版本号, 偏移写入后才会重新取值 */
  const offsetMs = computed(() => {
    state.value.onlineRev;
    return variant.value === "" ? 0 : online.lyricsOffsetMs(variant.value);
  });
  const lines = computed(() => parseLyrics(text.value, state.value.ui.lyricsEnhanced));

  watch(
    [() => toValue(entry)?.key ?? "", () => toValue(entry)?.lyricsName ?? "", () => state.value.ui.lyricsEnhanced],
    () => {
      const one = toValue(entry);
      const name = one?.lyricsName ?? "";
      const enhanced = state.value.ui.lyricsEnhanced;
      /* 签名与歌词缓存键同口径, 只用来判断同一份歌词是否已经拉过 */
      const sig = name === "" ? "" : name + (enhanced ? "#elrc" : "#lrc");
      if (sig !== "" && sig === loadedFor && status.value !== "empty") {
        return;
      }
      loadedFor = sig;
      /* 切换条目先回到加载态: 上一首的正文与状态都不保留, 也不显示空态 */
      text.value = "";
      status.value = name === "" ? "empty" : "loading";
      loadToken += 1;
      const token = loadToken;
      if (name === "") {
        return;
      }
      void (async () => {
        try {
          const body = await online.requestLyrics(name, enhanced);
          if (token !== loadToken) {
            return;
          }
          text.value = body;
          /* 正文为空或解析不出任何行都按无歌词处理 */
          status.value = lines.value.length === 0 ? "empty" : "ready";
        } catch {
          if (token === loadToken) {
            text.value = "";
            status.value = "empty";
          }
        }
      })();
    },
    { immediate: true }
  );

  watch(
    () => state.value.playing,
    (playing) => {
      if (timer !== null) {
        window.clearInterval(timer);
        timer = null;
      }
      if (!playing) {
        return;
      }
      /* 30fps 推进: 与旧实现的 33 毫秒定时器一致 */
      timer = window.setInterval(() => {
        tick.value += 1;
      }, 33);
    },
    { immediate: true }
  );

  onUnmounted(() => {
    if (timer !== null) {
      window.clearInterval(timer);
      timer = null;
    }
    /* 卸载后到达的拉取结果不再写回 */
    loadToken += 1;
  });

  return computed<LyricState>(() => {
    /* 读帧计数建立依赖, 否则播放位置推进不会触发重算 */
    tick.value;
    const list = lines.value;
    /* 播放中直接读音频当前位置, 逐字进度才有秒级以下的精度 */
    const baseMs = state.value.playing ? audioPositionMs() : state.value.positionMs;
    const sec = (baseMs + offsetMs.value) / 1000;
    const rawIndex = list.length === 0 ? -1 : lineIndexAt(list, sec);
    const index = list.length === 0 ? -1 : rawIndex < 0 ? 0 : rawIndex;
    const prog = index >= 0 ? wordProgressAt(list, index, sec, design.lyricsWordMaxSpanMs) : { index: -1, progress: 0 };
    return {
      lines: list,
      index,
      word: prog.index,
      progress: prog.progress,
      status: status.value,
      offsetMs: offsetMs.value,
      name: variant.value
    };
  });
}
