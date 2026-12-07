<script setup lang="ts">
/* 细滚动条: 与内容共用一个容器, 由内容的滚动事件与尺寸变化驱动, 内容不超出时整体隐藏 */
import { isRef, onUnmounted, ref, watchEffect } from "vue";
import type { Ref } from "vue";
import styles from "./ui.module.css";

/* 目标容器三种传入形态: 模板里解包过的元素, ref 本身, 取元素的函数 */
type TargetRef = HTMLElement | Ref<HTMLElement | null> | (() => HTMLElement | null) | null;

const props = defineProps<{ targetRef: TargetRef; deps?: unknown[] }>();

const state = ref({ top: 0, ratio: 0, show: false });

/* 三种形态统一取当前元素 */
const element = (): HTMLElement | null => {
  const raw = props.targetRef;
  if (typeof raw === "function") {
    return raw();
  }
  if (isRef(raw)) {
    return raw.value;
  }
  return raw;
};

const update = () => {
  const el = element();
  if (el === null) {
    state.value = { top: 0, ratio: 0, show: false };
    return;
  }
  const total = el.scrollHeight;
  const view = el.clientHeight;
  if (total <= view + 1) {
    state.value = { top: 0, ratio: 0, show: false };
    return;
  }
  state.value = {
    top: (el.scrollTop / total) * 100,
    ratio: Math.max(0.06, view / total),
    show: true
  };
};

let bound: HTMLElement | null = null;
let observer: ResizeObserver | null = null;
/* 上次挂监听时的依赖快照, 用来判断要不要重建 */
let snapshot: unknown[] = [];

/* 摘掉滚动监听与尺寸观察, 换目标或卸载时都走这里 */
const detach = () => {
  if (bound !== null) {
    bound.removeEventListener("scroll", update);
  }
  if (observer !== null) {
    observer.disconnect();
    observer = null;
  }
  bound = null;
};

/* 依赖逐个比较, 与 React 依赖数组的比较方式保持一致 */
const sameDeps = (deps: unknown[]): boolean => {
  if (deps.length !== snapshot.length) {
    return false;
  }
  for (let i = 0; i < deps.length; i += 1) {
    if (deps[i] !== snapshot[i]) {
      return false;
    }
  }
  return true;
};

/* 目标或依赖变化时重建监听: 目标可能在首帧之后才挂上, 内容高度也会随依赖改变 */
watchEffect(
  () => {
    const deps = props.deps ?? [];
    /* 读取依赖数组, 父组件重算依赖并重渲染时本副作用会重新执行 */
    void deps.length;
    const el = element();
    if (el === bound && sameDeps(deps)) {
      /* 目标没变: 只按当前几何刷新, 不必每次父组件渲染都重挂监听 */
      update();
      return;
    }
    detach();
    snapshot = deps.slice();
    if (el === null) {
      update();
      return;
    }
    bound = el;
    update();
    el.addEventListener("scroll", update, { passive: true });
    observer = new ResizeObserver(update);
    observer.observe(el);
  },
  { flush: "post" }
);

onUnmounted(detach);
</script>

<template>
  <div v-if="state.show" :class="styles.scrollTrack">
    <div
      :class="styles.scrollThumb"
      :style="{ top: state.top + '%', height: state.ratio * 100 + '%' }"
    />
  </div>
</template>
