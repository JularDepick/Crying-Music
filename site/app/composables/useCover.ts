/* 封面: 在线条目按封面名取缓存, 未命中或拉取失败时回退应用图标;
 * 只订阅在线曲库的通知, 播放进度变化不会让纯封面组件重算 */
import { computed, toValue, watch, type MaybeRefOrGetter } from "vue";
import { withBasePath } from "@/lib/basePath";
import { online } from "@/lib/online";
import { useApp } from "./useApp";
import type { Entry } from "@/lib/types";

export function useCover(entry: MaybeRefOrGetter<Entry | null>) {
  const { state } = useApp();
  const name = computed(() => toValue(entry)?.coverName ?? "");
  watch(
    name,
    (value) => {
      if (value !== "") {
        void online.requestCover(value).catch(() => undefined);
      }
    },
    { immediate: true }
  );
  return computed(() => {
    /* 依赖在线曲库版本号, 缓存到位后重算 */
    state.value.onlineRev;
    const key = name.value;
    const cached = key === "" ? "" : online.coverUrl(key);
    return cached !== "" ? cached : withBasePath("/favicon.png");
  });
}
