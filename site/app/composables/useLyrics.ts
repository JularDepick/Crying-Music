/* 歌词状态: 文本按当前条目加载, 播放位置以 30fps 推进, 供歌词页取用 */
import { computed, onUnmounted, ref, toValue, watch, type MaybeRefOrGetter, type Ref } from "vue";
import { useApp } from "./useApp";
import { parseLyrics, lineIndexAt, wordProgressAt } from "@/lib/lyrics";
import { online } from "@/lib/online";
import { audioPositionMs } from "@/lib/audio";
import { design } from "@/lib/design";
import type { Entry } from "@/lib/types";
import type { LyricLine as Line } from "@/lib/lyrics";

export interface LyricState {
  lines: Line[];
  index: number;
  word: number;
  progress: number;
  placeholder: boolean;
  offsetMs: number;
  name: string;
}

/* 歌词状态: 返回单一 ref, 字段与原 React 实现保持一致 */
export function useLyrics(entry: MaybeRefOrGetter<Entry | null>): Ref<LyricState> {
  const { state } = useApp();
  /* 歌词原文: 条目切换时先清空, 拉取失败也只清空, 与原实现一致 */
  const text = ref("");
  /* 空稿标记: 原实现只在加载前后写入 false, 这里保持同一行为 */
  const placeholder = ref(false);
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
      text.value = "";
      placeholder.value = false;
      loadToken += 1;
      const token = loadToken;
      const one = toValue(entry);
      if (one === null || one.lyricsName === "") {
        return;
      }
      const enhanced = state.value.ui.lyricsEnhanced;
      void (async () => {
        try {
          const body = await online.requestLyrics(one.lyricsName, enhanced);
          if (token === loadToken) {
            text.value = body;
            placeholder.value = false;
          }
        } catch {
          if (token === loadToken) {
            text.value = "";
            placeholder.value = false;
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
      placeholder: placeholder.value,
      offsetMs: offsetMs.value,
      name: variant.value
    };
  });
}
