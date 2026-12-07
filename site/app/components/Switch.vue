<script setup lang="ts">
/* 开关: 点击后把取反的布尔值交给调用方, 自身不保存状态 */
import styles from "./ui.module.css";

defineProps<{ checked: boolean }>();

const emit = defineEmits<{ change: [on: boolean] }>();
</script>

<template>
  <button
    type="button"
    role="switch"
    :aria-checked="checked"
    :class="[styles.switch, checked && styles.switchOn]"
    @click="emit('change', !checked)"
  >
    <span :class="styles.knob" />
  </button>
</template>
