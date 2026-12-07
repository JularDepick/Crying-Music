<script setup lang="ts">
/* 歌词行: 非当前行纯文本, 当前行按词级时间戳着色, 边界停在词内由渐变实现 */
import { computed, type CSSProperties } from "vue";
import type { LyricLine } from "@/lib/lyrics";

const props = defineProps<{
  line: LyricLine;
  isCurrent: boolean;
  word: number;
  progress: number;
  fontSize: number;
  fontFamily: string;
  baseColor: string;
  sungColor: string;
  /* 单行进度: 只渲染当前这一行, 进度取整行比例由调用方给出 */
  percentOnly?: number;
}>();

/* 行样式: 字号与颜色由调用侧给出, 数值需要显式补 px */
const lineStyle = computed<CSSProperties>(() => ({
  fontSize: props.fontSize + "px",
  fontFamily: props.fontFamily,
  lineHeight: 1.5,
  textAlign: "center",
  whiteSpace: "pre-wrap",
  wordBreak: "break-word",
  color: props.baseColor
}));

/* 每个词片段的着色: 已唱纯色, 正在唱的词用左右两端同色的渐变截断 */
const wordStyle = (index: number): CSSProperties => {
  if (index < props.word) {
    return { color: props.sungColor };
  }
  if (index === props.word) {
    const p = props.percentOnly !== undefined ? props.percentOnly : props.progress;
    const percent = (p * 100).toFixed(2);
    return {
      backgroundImage:
        "linear-gradient(90deg, " + props.sungColor + " " + percent + "%, " + props.baseColor + " " + percent + "%)",
      WebkitBackgroundClip: "text",
      backgroundClip: "text",
      color: "transparent"
    };
  }
  return { color: props.baseColor };
};
</script>

<template>
  <div :style="lineStyle">
    <template v-if="!isCurrent || line.words.length === 0">{{ line.text }}</template>
    <template v-else>
      <span v-if="line.head !== ''">{{ line.head }}</span>
      <span v-for="(one, index) in line.words" :key="index" :style="wordStyle(index)">{{ one.text }}</span>
    </template>
  </div>
</template>
