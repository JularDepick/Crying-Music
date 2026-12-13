/* 封面: 在线条目按封面名取缓存, 未命中或拉取失败时回退应用图标;
 * 传入观察元素时按可视区请求, 未传时退化为挂载即请求;
 * 传入停用开关时既不观察也不入队, 缓存命中仍照常显示;
 * 只跟踪本名称的封面地址变化, 播放进度变化不会让封面组件重算 */
import { computed, onScopeDispose, ref, toValue, watch, type MaybeRefOrGetter } from "vue";
import { withBasePath } from "@/lib/basePath";
import { online } from "@/lib/online";
import type { Entry } from "@/lib/types";

/* 兜底图标: 未命中或失败时用应用图标 */
const FALLBACK_COVER = withBasePath("/favicon.png");

/* 预取边距: 可视区外多留一段, 滚动时少出现空白 */
const COVER_ROOT_MARGIN = "200px";

/* 共享观察器: 全站一个实例, 元素到回调走 WeakMap, 卸载即解除观察 */
const handlers = new WeakMap<Element, (inside: boolean) => void>();
let shared: IntersectionObserver | null = null;

function sharedObserver(): IntersectionObserver {
  if (shared === null) {
    shared = new IntersectionObserver(
      (records) => {
        for (const one of records) {
          const notify = handlers.get(one.target);
          if (notify !== undefined) {
            notify(one.isIntersecting);
          }
        }
      },
      { rootMargin: COVER_ROOT_MARGIN }
    );
  }
  return shared;
}

export function useCover(
  entry: MaybeRefOrGetter<Entry | null>,
  target?: MaybeRefOrGetter<Element | null>,
  inactive?: MaybeRefOrGetter<boolean>
) {
  const name = computed(() => toValue(entry)?.coverName ?? "");

  /* 停用开关: 意义与桌面端 ownsPlayerSideEffects 的职责分工同构;
   * 停用期间等价于没有观察目标, 不观察也不入队, 但缓存命中照常显示 */
  const stopped = computed(() => inactive !== undefined && toValue(inactive) === true);

  /* 封面版本号: 只有本名称的地址真的变化才自增, 其余通知一律忽略 */
  const rev = ref(0);

  /* 可视状态: 只在翻转时发起或撤销请求 */
  let visible = false;
  let node: Element | null = null;

  let lastUrl = name.value === "" ? "" : online.coverUrl(name.value);
  const stopNotify = online.subscribe(() => {
    const next = name.value === "" ? "" : online.coverUrl(name.value);
    if (next === lastUrl) {
      return;
    }
    /* 地址从有变空说明缓存被清理了: 仍在视口里的封面要重新拉一次,
     * 否则会一直停在兜底图标上, 直到切歌或重新滚动 */
    const cleared = lastUrl !== "" && next === "";
    lastUrl = next;
    rev.value += 1;
    if (cleared && visible === true && stopped.value !== true && name.value !== "") {
      void online.requestCoverVisible(name.value).catch(() => undefined);
    }
  });

  const show = (on: boolean) => {
    /* 停用期间即使被残留的观察回调叫醒也不发起请求 */
    const wanted = on && !stopped.value;
    if (wanted === visible) {
      return;
    }
    visible = wanted;
    const value = name.value;
    if (value === "") {
      return;
    }
    if (wanted) {
      void online.requestCoverVisible(value).catch(() => undefined);
    } else {
      online.releaseCover(value);
    }
  };

  const unbind = () => {
    if (node === null) {
      return;
    }
    handlers.delete(node);
    shared?.unobserve(node);
    node = null;
  };

  /* 观察元素变化: 旧元素先撤销再挂新元素, 卸载时传 null */
  const bind = (el: Element | null) => {
    if (el === node) {
      return;
    }
    unbind();
    show(false);
    if (el === null) {
      return;
    }
    node = el;
    handlers.set(el, (inside) => show(inside));
    sharedObserver().observe(el);
  };

  /* 老调用方式没有观察元素: 挂载即请求背景封面, 与改造前一致 */
  const lazy = target !== undefined && typeof IntersectionObserver !== "undefined";
  if (lazy) {
    /* 停用等价于目标为 null: 断开观察并撤销仍在排队的请求, 恢复时按当前目标重新挂上 */
    watch(() => (stopped.value ? null : (toValue(target) ?? null)), bind, {
      immediate: true,
      flush: "post"
    });
    watch(name, (value, old) => {
      /* 只有可见时才持有引用: 不可见或已停用都没有可撤销的排队请求,
       * 盲目撤销会把其他使用者的同名引用一起减掉 */
      if (visible && old !== "" && old !== value) {
        online.releaseCover(old);
      }
      if (!stopped.value && value !== "" && visible) {
        void online.requestCoverVisible(value).catch(() => undefined);
      }
    });
  } else {
    /* 无观察元素时同样尊重停用: 停用期间不发请求, 恢复时补一次 */
    watch(
      [name, stopped],
      ([value, off]) => {
        if (off || value === "") {
          return;
        }
        void online.requestCover(value).catch(() => undefined);
      },
      { immediate: true }
    );
  }

  onScopeDispose(() => {
    stopNotify();
    unbind();
    /* 卸载时撤销仍在排队的请求 */
    show(false);
  });

  return computed(() => {
    /* 依赖本名称与封面地址变化, 不读整个 state */
    rev.value;
    const key = name.value;
    const cached = key === "" ? "" : online.coverUrl(key);
    return cached !== "" ? cached : FALLBACK_COVER;
  });
}
