<script setup lang="ts" generic="T extends string | number">
/* 单选组: 一组互斥选项, 选中判定按字符串比较, 数字与文本值都能用 */
import styles from "./ui.module.css";

const props = defineProps<{
  options: { label: string; value: T }[];
  value: T;
  /* 单选组的可访问名: 读屏会读出来, 不传时只读各项标签 */
  groupLabel?: string;
}>();

const emit = defineEmits<{ change: [value: T] }>();

const isOn = (option: { label: string; value: T }): boolean =>
  String(option.value) === String(props.value);
</script>

<template>
  <div :class="styles.choose" role="radiogroup" :aria-label="groupLabel">
    <button
      v-for="one in options"
      :key="String(one.value)"
      type="button"
      role="radio"
      :aria-checked="isOn(one)"
      :class="[styles.chooseItem, isOn(one) && styles.chooseItemOn]"
      @click="emit('change', one.value)"
    >
      <span :class="styles.radio">
        <span v-if="isOn(one)" :class="styles.radioDot" />
      </span>
      {{ one.label }}
    </button>
  </div>
</template>
