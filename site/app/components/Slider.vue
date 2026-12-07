<script setup lang="ts">
/* 滑块: 横向用于进度, 竖向用于音量; 指针拖动与键盘都可用, 拖动中只回 input, 抬手才回 commit */
import { computed, ref } from "vue";
import styles from "./ui.module.css";

const props = withDefaults(
  defineProps<{
    value: number;
    max: number;
    vertical?: boolean;
    enabled?: boolean;
    ariaLabel?: string;
  }>(),
  { vertical: false, enabled: true }
);

const emit = defineEmits<{ input: [value: number]; commit: [value: number] }>();

const trackRef = ref<HTMLDivElement | null>(null);
const dragging = ref(false);

/* 轨道填充比例, max 为 0 时按 0 处理 */
const ratio = computed(() => (props.max > 0 ? Math.max(0, Math.min(1, props.value / props.max)) : 0));

/* 指针位置换算成取值: 竖向从下往上量, 横向从左往右量 */
const valueAt = (event: PointerEvent): number => {
  const el = trackRef.value;
  if (el === null) {
    return 0;
  }
  const rect = el.getBoundingClientRect();
  const r = props.vertical
    ? 1 - (event.clientY - rect.top) / rect.height
    : (event.clientX - rect.left) / rect.width;
  return Math.round(Math.max(0, Math.min(1, r)) * props.max);
};

const down = (event: PointerEvent) => {
  if (!props.enabled) {
    return;
  }
  trackRef.value?.setPointerCapture(event.pointerId);
  dragging.value = true;
  emit("input", valueAt(event));
};

const move = (event: PointerEvent) => {
  if (!dragging.value || !props.enabled) {
    return;
  }
  emit("input", valueAt(event));
};

const up = (event: PointerEvent) => {
  if (!dragging.value) {
    return;
  }
  dragging.value = false;
  emit("commit", valueAt(event));
};

/* 方向键按 1% 步进, Home 与 End 直达两端 */
const key = (event: KeyboardEvent) => {
  if (!props.enabled) {
    return;
  }
  let delta = 0;
  if (event.key === "ArrowRight" || event.key === "ArrowUp") {
    delta = Math.max(1, Math.round(props.max / 100));
  } else if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
    delta = -Math.max(1, Math.round(props.max / 100));
  } else if (event.key === "Home") {
    emit("input", 0);
    emit("commit", 0);
    event.preventDefault();
    return;
  } else if (event.key === "End") {
    emit("input", props.max);
    emit("commit", props.max);
    event.preventDefault();
    return;
  }
  if (delta !== 0) {
    const next = Math.max(0, Math.min(props.max, Math.round(props.value + delta)));
    emit("input", next);
    emit("commit", next);
    event.preventDefault();
  }
};
</script>

<template>
  <div
    ref="trackRef"
    role="slider"
    tabindex="0"
    :aria-label="ariaLabel"
    aria-valuemin="0"
    :aria-valuemax="max"
    :aria-valuenow="Math.round(value)"
    :class="[styles.slider, vertical && styles.sliderVertical]"
    :style="enabled ? undefined : { opacity: 0.5 }"
    @pointerdown="down"
    @pointermove="move"
    @pointerup="up"
    @pointercancel="up"
    @keydown="key"
  >
    <div :class="styles.sliderTrack">
      <div
        :class="styles.sliderFill"
        :style="vertical ? { height: ratio * 100 + '%' } : { width: ratio * 100 + '%' }"
      />
      <div
        :class="styles.sliderThumb"
        :style="vertical ? { bottom: ratio * 100 + '%', top: 'auto' } : { left: ratio * 100 + '%' }"
      />
    </div>
  </div>
</template>
