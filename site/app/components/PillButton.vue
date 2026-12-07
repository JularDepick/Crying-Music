<script setup lang="ts">
/* 胶囊按钮: 默认插槽放文字或图标加文字, active 表示当前选中, warn 切换到危险态样式 */
import { computed } from "vue";
import type { CSSProperties } from "vue";
import styles from "./ui.module.css";

const props = defineProps<{
  active?: boolean;
  warn?: boolean;
  width?: number;
  title?: string;
  disabled?: boolean;
  style?: CSSProperties;
}>();

const emit = defineEmits<{ click: [] }>();

/* 行内样式: 固定宽度写在前面, 调用方样式可以覆盖 */
const boxStyle = computed<CSSProperties>(() => ({ width: props.width, ...(props.style ?? {}) }));
</script>

<template>
  <button
    type="button"
    :title="title"
    :disabled="disabled"
    :class="[styles.pill, active && styles.active, warn && styles.confirm]"
    :style="boxStyle"
    @click="emit('click')"
  >
    <slot />
  </button>
</template>
