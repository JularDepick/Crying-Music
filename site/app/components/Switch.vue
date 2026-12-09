<script setup lang="ts">
/* 开关: 点击后把取反的布尔值交给调用方, 自身不保存状态;
 * role=switch 没有可读文本, 调用方必须传 ariaLabel 说明它控制什么 */
import styles from "./ui.module.css";

defineProps<{ checked: boolean; ariaLabel?: string }>();

const emit = defineEmits<{ change: [on: boolean] }>();
</script>

<template>
  <button
    type="button"
    role="switch"
    :aria-checked="checked"
    :aria-label="ariaLabel"
    :class="[styles.switch, checked && styles.switchOn]"
    @click="emit('change', !checked)"
  >
    <span :class="styles.knob" />
  </button>
</template>
