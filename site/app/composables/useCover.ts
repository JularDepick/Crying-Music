/* 封面: 在线条目按封面名取缓存, 未命中或拉取失败时回退应用图标;
 * 传入观察元素时按可视区请求, 未传时退化为挂载即请求;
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

export function useCover(entry: MaybeRefOrGetter<Entry | null>, target?: MaybeRefOrGetter<Element | null>) {
  const name = computed(() => toValue(entry)?.coverName ?? "");

  /* 封面版本号: 只有本名称的地址真的变化才自增, 其余通知一律忽略 */
  const rev = ref(0);
  let lastUrl = name.value === "" ? "" : online.coverUrl(name.value);
  const stopNotify = online.subscribe(() => {
    const next = name.value === "" ? "" : online.coverUrl(name.value);
    if (next !== lastUrl) {
      lastUrl = next;
      rev.value += 1;
    }
  });

  /* 可视状态: 只在翻转时发起或撤销请求 */
  let visible = false;
  let node: Element | null = null;

  const show = (on: boolean) => {
    if (on === visible) {
      return;
    }
    visible = on;
    const value = name.value;
    if (value === "") {
      return;
    }
    if (on) {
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
    watch(() => toValue(target), bind, { immediate: true, flush: "post" });
    watch(name, (value, old) => {
      if (old !== "" && old !== value) {
        online.releaseCover(old);
      }
      if (value !== "" && visible) {
        void online.requestCoverVisible(value).catch(() => undefined);
      }
    });
  } else {
    watch(
      name,
      (value) => {
        if (value !== "") {
          void online.requestCover(value).catch(() => undefined);
        }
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
