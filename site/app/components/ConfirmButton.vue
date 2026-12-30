<script setup lang="ts">
/* 二次确认: 首击进入确认态, 确认态内 3 秒再击才执行, 超时或隐藏回退;
 * 双击间隔内的第二次点击是误触, 一并忽略 */
import { onUnmounted, ref } from "vue";
import styles from "./ui.module.css";

withDefaults(
  defineProps<{
    label: string;
    confirmLabel: string;
    iconName?: string;
    width?: number;
    disabled?: boolean;
  }>(),
  { width: 80 }
);

const emit = defineEmits<{ confirm: [] }>();

const confirming = ref(false);
const lastClick = ref(0);
const timer = ref<number | null>(null);

/* 只清定时器, 状态由调用处决定是否回退 */
const stop = () => {
  if (timer.value !== null) {
    window.clearTimeout(timer.value);
    timer.value = null;
  }
};

const click = () => {
  const now = Date.now();
  if (confirming.value) {
    /* 400 毫秒内的第二击视为双击误触, 不执行也不重置计时 */
    if (now - lastClick.value < 400) {
      return;
    }
    lastClick.value = now;
    stop();
    confirming.value = false;
    emit("confirm");
    return;
  }
  lastClick.value = now;
  confirming.value = true;
  stop();
  timer.value = window.setTimeout(() => {
    timer.value = null;
    confirming.value = false;
  }, 3000);
};

onUnmounted(stop);
</script>

<template>
  <button
    type="button"
    :disabled="disabled"
    :class="[styles.pill, confirming && styles.confirm]"
    :style="confirming ? { width: width + 'px', border: '1px solid var(--warn-red)' } : { width: width + 'px' }"
    :aria-label="confirming ? confirmLabel : label"
    @click="click"
  >
    <Icon
      v-if="iconName"
      :name="iconName"
      :size="15"
      :color="confirming ? 'var(--warn-red)' : 'var(--btn-icon-color)'"
    />
    {{ confirming ? confirmLabel : label }}
  </button>
</template>
