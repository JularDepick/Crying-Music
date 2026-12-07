<script setup lang="ts">
/* 图标按钮: 按钮宽高与图标尺寸共用 size, 禁用时交给样式表上色; 图标颜色优先取 activeColor */
import { computed } from "vue";
import type { CSSProperties } from "vue";
import styles from "./ui.module.css";

const props = withDefaults(
  defineProps<{
    name: string;
    size?: number;
    color?: string;
    title?: string;
    disabled?: boolean;
    style?: CSSProperties;
    activeColor?: string;
  }>(),
  { size: 20 }
);

const emit = defineEmits<{ click: [] }>();

/* 行内样式合并顺序与 React 版一致: 先尺寸与颜色, 再叠加调用方样式 */
const boxStyle = computed<CSSProperties>(() => ({
  width: props.size + "px",
  height: props.size + "px",
  color: props.disabled ? undefined : props.color,
  ...(props.style ?? {})
}));
</script>

<template>
  <button
    type="button"
    :class="styles.iconBtn"
    :title="title"
    :aria-label="title ?? name"
    :disabled="disabled"
    :style="boxStyle"
    @click="emit('click')"
  >
    <Icon :name="name" :size="size" :color="activeColor ?? 'currentColor'" />
  </button>
</template>
