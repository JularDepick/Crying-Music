/* 窄屏判定: 与旧实现一致, 以窗口宽度是否小于阈值为准 */
import { onMounted, onUnmounted, ref } from "vue";

export function useNarrow(maxWidth = 1000) {
  const narrow = ref(false);
  let query: MediaQueryList | null = null;
  const update = () => {
    narrow.value = query !== null ? query.matches : false;
  };
  onMounted(() => {
    query = window.matchMedia("(max-width: " + maxWidth + "px)");
    update();
    query.addEventListener("change", update);
  });
  onUnmounted(() => {
    query?.removeEventListener("change", update);
    query = null;
  });
  return narrow;
}
