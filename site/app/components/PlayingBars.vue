<script setup lang="ts">
/* 播放中的四根跳动柱: 相位偏移与参考 svg 一致 */
import styles from "./player.module.css";

withDefaults(
  defineProps<{
    active: boolean;
    size?: number;
    color?: string;
  }>(),
  { size: 17 }
);

/* 四根柱的相位偏移, 与参考 svg 一致 */
const delays = [0, 0.8, 0.9, 0.7];

/* 柱宽随整体尺寸缩放, 但不小于 1.5 像素 */
const barWidth = (size: number): number => Math.max(1.5, size / 9);
</script>

<template>
  <span
    :class="[styles.playingBars, !active && styles.playingBarsPaused]"
    :style="{ width: size + 'px', height: size + 'px', color }"
    aria-hidden="true"
  >
    <span
      v-for="(one, index) in delays"
      :key="index"
      :style="{ animationDelay: (-one * 1.2).toFixed(2) + 's', width: barWidth(size) + 'px' }"
    />
  </span>
</template>
