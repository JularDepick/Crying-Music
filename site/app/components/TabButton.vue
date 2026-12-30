<script setup lang="ts">
/* 顶部标签页按钮: 选中态改文字色, 下划线由 tabUnderline 元素承担 */
import styles from "./ui.module.css";

withDefaults(defineProps<{ label: string; selected: boolean; width?: number }>(), { width: 96 });

const emit = defineEmits<{ click: [] }>();
</script>

<template>
  <button
    type="button"
    :class="[styles.tab, selected && styles.tabSelected]"
    :style="{ width: width + 'px' }"
    @click="emit('click')"
  >
    {{ label }}
    <span :class="styles.tabUnderline" />
  </button>
</template>
