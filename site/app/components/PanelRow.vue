<script setup lang="ts">
/* 播放列表的一行: 封面即播放按钮, 文本区单击选中, 双击播放 */
import { computed } from "vue";
import { useCover } from "@/composables/useCover";
import type { Entry } from "@/lib/types";
import styles from "./player.module.css";

const props = defineProps<{
  entry: Entry;
  index: number;
  playingKey: string;
  /* 原实现传入但未参与渲染, 保留属性以对照源文件 */
  playing: boolean;
  selected: boolean;
}>();

const emit = defineEmits<{ select: []; play: []; remove: [] }>();

const cover = useCover(() => props.entry);
const isPlaying = computed(() => props.entry.key === props.playingKey);
</script>

<template>
  <div
    :class="[
      styles.panelRow,
      index % 2 === 1 && styles.panelRowOdd,
      selected && styles.panelRowSelected
    ]"
  >
    <button type="button" :class="styles.panelCoverBtn" title="播放这一行" @click="emit('play')">
      <img :class="styles.panelCover" :src="cover" alt="" loading="lazy" decoding="async" />
    </button>
    <div :class="[styles.panelText, isPlaying && styles.panelPlaying]">
      <span :title="entry.songname">{{ entry.songname }}</span>
      <small>{{ entry.singer }}</small>
    </div>
    <button
      type="button"
      :class="styles.panelActions"
      aria-label="选中, 双击播放"
      title="双击播放"
      @click="emit('select')"
      @dblclick="emit('play')"
    />
    <span v-if="!isPlaying" :class="styles.panelRemove">
      <IconButton name="function/delete" :size="16" title="从队列移除" @click="emit('remove')" />
    </span>
  </div>
</template>
