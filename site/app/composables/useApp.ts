/* 应用状态桥: 全局唯一 store 实例 + 版本号驱动 Vue 响应式;
 * store 每次 patch 都会换一个新的 state 对象, 因此用版本号让 computed 重新求值 */
import { computed, ref } from "vue";
import { AppStore } from "@/lib/store";

let store: AppStore | null = null;
const version = ref(0);

export function appStore(): AppStore {
  if (store === null) {
    store = new AppStore();
    store.subscribe(() => {
      version.value += 1;
    });
  }
  return store;
}

export function useApp() {
  const instance = appStore();
  const state = computed(() => {
    /* 读版本号建立依赖, 否则 store 变化不会触发重算 */
    version.value;
    return instance.state;
  });
  return { store: instance, state };
}
