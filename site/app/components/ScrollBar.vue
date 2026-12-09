<script setup lang="ts">
/* 细滚动条: 与内容共用一个容器, 由内容的滚动事件与尺寸变化驱动, 内容不超出时整体隐藏; 支持拖动, 轨道点击与方向键 */
import { isRef, onUnmounted, ref, watchEffect } from "vue";
import type { Ref } from "vue";
import styles from "./ui.module.css";

/* 目标容器三种传入形态: 模板里解包过的元素, ref 本身, 取元素的函数 */
type TargetRef = HTMLElement | Ref<HTMLElement | null> | (() => HTMLElement | null) | null;

const props = defineProps<{ targetRef: TargetRef; deps?: unknown[] }>();

/* 滑块最小占比: 太短不好按住, 顶部位置必须与这个下限同口径, 否则拖到底会越出轨道 */
const MIN_RATIO_PCT = 6;

/* top 是滑块顶部百分比, ratio 是滑块高度占比, percent 是内容滚动进度 (给无障碍属性用) */
const state = ref({ top: 0, ratio: 0, show: false, percent: 0 });
const trackEl = ref<HTMLDivElement | null>(null);
const thumbEl = ref<HTMLDivElement | null>(null);

/* 拖动起点: 按下时的指针纵坐标与当时的内容滚动量, 拖动中只按位移换算 */
let drag: { y: number; top: number } | null = null;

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

const clamp = (value: number, min: number, max: number): number =>
  value < min ? min : value > max ? max : value;

const update = () => {
  /* 拖动中的滚动由本次拖动引起, 这里不重算, 避免滚动事件与拖动换算互相拉扯 */
  if (drag !== null) {
    return;
  }
  const el = element();
  if (el === null) {
    state.value = { top: 0, ratio: 0, show: false, percent: 0 };
    return;
  }
  const total = el.scrollHeight;
  const view = el.clientHeight;
  const scrollable = total - view;
  if (total <= view + 1) {
    state.value = { top: 0, ratio: 0, show: false, percent: 0 };
    return;
  }
  /* 顶部位置按真实滚动比例算, 再用 100 减去滑块占比夹取, 保证 top 与 height 相加不越过轨道 */
  const ratioPct = Math.max(MIN_RATIO_PCT, (view / total) * 100);
  state.value = {
    top: clamp((el.scrollTop / total) * 100, 0, 100 - ratioPct),
    ratio: ratioPct / 100,
    show: true,
    percent: scrollable > 0 ? (el.scrollTop / scrollable) * 100 : 0
  };
};

/* 滑块可走的像素行程: 轨道高度减去滑块高度, 与滑块的百分比定位同一口径 */
const travel = (): number => {
  const track = trackEl.value;
  const thumb = thumbEl.value;
  if (track === null || thumb === null) {
    return 0;
  }
  return Math.max(0, track.clientHeight - thumb.offsetHeight);
};

/* 写入内容滚动量并同步滑块, 拖动期间不依赖内容滚动事件 */
const scrollTo = (top: number) => {
  const el = element();
  if (el === null) {
    return;
  }
  const total = el.scrollHeight;
  const scrollable = Math.max(0, total - el.clientHeight);
  if (total <= 0) {
    return;
  }
  const next = clamp(Math.round(top), 0, scrollable);
  el.scrollTop = next;
  /* 滑块定位与 update 用同一夹取口径, 拖动过程中也不会顶出轨道 */
  state.value = {
    top: clamp((next / total) * 100, 0, 100 - state.value.ratio * 100),
    ratio: state.value.ratio,
    show: state.value.show,
    percent: scrollable > 0 ? (next / scrollable) * 100 : 0
  };
};

/* 记录起点并接管指针: 指针捕获挂在轨道上, 移出轨道也能继续拖 */
const beginDrag = (event: PointerEvent, top: number, track: HTMLElement) => {
  event.preventDefault();
  drag = { y: event.clientY, top };
  track.setPointerCapture(event.pointerId);
  scrollTo(top);
};

/* 按在轨道空白处: 先按点击位置对齐滑块中心, 再继续拖 */
const onTrackDown = (event: PointerEvent) => {
  const el = element();
  const track = trackEl.value;
  if (el === null || track === null || event.button !== 0) {
    return;
  }
  const range = travel();
  const scrollable = el.scrollHeight - el.clientHeight;
  if (range <= 0 || scrollable <= 0) {
    return;
  }
  const local = (event.clientY - track.getBoundingClientRect().top) / range;
  beginDrag(event, clamp(local, 0, 1) * scrollable, track);
};

/* 按在滑块本体: 保持当前位置, 只按指针位移换算, 抓住哪里就从哪里走 */
const onThumbDown = (event: PointerEvent) => {
  const el = element();
  const track = trackEl.value;
  if (el === null || track === null || event.button !== 0) {
    return;
  }
  event.stopPropagation();
  beginDrag(event, el.scrollTop, track);
};

const onMove = (event: PointerEvent) => {
  const el = element();
  if (drag === null || el === null) {
    return;
  }
  const range = travel();
  const scrollable = el.scrollHeight - el.clientHeight;
  if (range <= 0 || scrollable <= 0) {
    return;
  }
  scrollTo(drag.top + ((event.clientY - drag.y) / range) * scrollable);
};

const onUp = () => {
  if (drag === null) {
    return;
  }
  drag = null;
  update();
};

/* 方向键按视口高度的十分之一步进, PageUp 与 PageDown 整屏, Home 与 End 直达两端 */
const onKey = (event: KeyboardEvent) => {
  const el = element();
  if (el === null) {
    return;
  }
  const page = el.clientHeight;
  const step = Math.max(16, Math.round(page / 10));
  let delta = 0;
  if (event.key === "ArrowDown") {
    delta = step;
  } else if (event.key === "ArrowUp") {
    delta = -step;
  } else if (event.key === "PageDown") {
    delta = page;
  } else if (event.key === "PageUp") {
    delta = -page;
  } else if (event.key === "Home") {
    event.preventDefault();
    scrollTo(0);
    return;
  } else if (event.key === "End") {
    event.preventDefault();
    scrollTo(el.scrollHeight);
    return;
  } else {
    return;
  }
  event.preventDefault();
  scrollTo(el.scrollTop + delta);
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
  drag = null;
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
  <div
    v-if="state.show"
    ref="trackEl"
    role="scrollbar"
    tabindex="0"
    aria-label="内容滚动条"
    aria-orientation="vertical"
    aria-valuemin="0"
    aria-valuemax="100"
    :aria-valuenow="Math.round(state.percent)"
    :class="styles.scrollTrack"
    @pointerdown="onTrackDown"
    @pointermove="onMove"
    @pointerup="onUp"
    @pointercancel="onUp"
    @lostpointercapture="onUp"
    @keydown="onKey"
  >
    <div
      ref="thumbEl"
      :class="styles.scrollThumb"
      :style="{ top: state.top + '%', height: state.ratio * 100 + '%' }"
      @pointerdown="onThumbDown"
    />
  </div>
</template>
