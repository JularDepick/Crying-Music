<script setup lang="ts">
/* 列表行: 勾选, 封面, 曲名与歌手, 喜欢与跳转, 时长
 * 行的单击与双击由行自身消化, 定位请求交给宿主 */
import { computed } from "vue";
import { useApp } from "@/composables/useApp";
import { useCover } from "@/composables/useCover";
import { int2mmss } from "@/lib/format";
import type { Entry } from "@/lib/types";
import styles from "./list.module.css";

const props = defineProps<{
  entry: Entry;
  index: number;
  listId: string;
  entries: Entry[];
  highlight?: string;
  /* 宿主提供定位回调时为真, 才显示回到来源页的按钮 */
  canLocate?: boolean;
}>();

const emit = defineEmits<{ locate: [entry: Entry] }>();

const { state, store } = useApp();
const cover = useCover(() => props.entry);
const batch = computed(() => {
  /* 读一次 state 建立依赖: store 的查询方法读普通字段, 不进响应式 */
  state.value.batch;
  return store.batchOf(props.listId);
});
const checked = computed(() => state.value.checked.includes(props.entry.key));
const selected = computed(() => {
  state.value.selected;
  return store.selectionOf(props.listId) === props.entry.key;
});
const playingRow = computed(() => state.value.currentKey === props.entry.key);
const liked = computed(() => state.value.liked.includes(props.entry.key));

/* 命中关键字着色: 大小写不敏感, 只标记第一处 */
const splitHighlight = (text: string, keyword?: string): { text: string; mark: boolean }[] => {
  if (keyword === undefined || keyword === "") {
    return [{ text, mark: false }];
  }
  const at = text.toLowerCase().indexOf(keyword.toLowerCase());
  if (at < 0) {
    return [{ text, mark: false }];
  }
  return [
    { text: text.slice(0, at), mark: false },
    { text: text.slice(at, at + keyword.length), mark: true },
    { text: text.slice(at + keyword.length), mark: false }
  ];
};

const nameParts = computed(() => splitHighlight(props.entry.songname, props.highlight));
const singerParts = computed(() => splitHighlight(props.entry.singer, props.highlight));

/* 批处理态下单击只改勾选, 否则只选中不播放 */
const rowClick = () => {
  if (batch.value) {
    store.toggleChecked(props.entry.key);
    return;
  }
  store.select(props.listId, props.entry.key);
};

const rowDouble = () => {
  if (batch.value || playingRow.value) {
    return;
  }
  store.playRow(props.entry, props.entries);
};

const checkClick = (event: MouseEvent) => {
  event.stopPropagation();
  store.toggleChecked(props.entry.key);
};

/* 封面即播放按钮: 已在本行播放时切换播放与暂停 */
const coverClick = (event: MouseEvent) => {
  event.stopPropagation();
  if (batch.value) {
    store.toggleChecked(props.entry.key);
    return;
  }
  if (playingRow.value) {
    store.togglePlay();
    return;
  }
  store.playRow(props.entry, props.entries);
};

const coverDoubleClick = (event: MouseEvent) => {
  event.stopPropagation();
};
</script>

<template>
  <div
    :class="[
      styles.row,
      styles.rowHover,
      index % 2 === 1 && styles.rowOdd,
      (selected || checked) && styles.rowSelected
    ]"
    :title="entry.songname"
    @click="rowClick"
    @dblclick="rowDouble"
  >
    <div :class="styles.rowInner">
      <button
        v-if="batch"
        type="button"
        :class="[styles.check, checked && styles.checkOn]"
        :title="checked ? '取消勾选' : '勾选'"
        @click="checkClick"
      >
        <Icon v-if="checked" name="function/checked_stark" :size="8" color="var(--main-area-color)" />
      </button>

      <button
        type="button"
        :class="styles.cover"
        :title="playingRow ? (state.playing ? '暂停' : '播放') : '播放这一行'"
        @click="coverClick"
        @dblclick="coverDoubleClick"
      >
        <img :class="styles.coverImg" :src="cover" alt="" loading="lazy" decoding="async" />
        <span :class="[styles.coverMask, !batch && (playingRow || selected) && styles.coverMaskOn]" />
        <span v-if="!batch" :class="styles.coverIcon">
          <Icon
            :name="playingRow && state.playing ? 'playerbar/pause' : 'playerbar/play'"
            :size="17"
            color="var(--btn-hover-color)"
          />
        </span>
        <span v-if="!batch && playingRow" :class="styles.coverBars">
          <PlayingBars :active="state.playing" :size="17" />
        </span>
      </button>

      <div :class="styles.textCol">
        <span :class="[styles.songName, playingRow && styles.playingText]">
          <template v-for="(part, at) in nameParts" :key="at">
            <mark v-if="part.mark" :class="styles.mark">{{ part.text }}</mark>
            <template v-else>{{ part.text }}</template>
          </template>
        </span>
        <span :class="[styles.singer, playingRow && styles.playingText]">
          <template v-for="(part, at) in singerParts" :key="at">
            <mark v-if="part.mark" :class="styles.mark">{{ part.text }}</mark>
            <template v-else>{{ part.text }}</template>
          </template>
        </span>
      </div>

      <div :class="styles.actions">
        <IconButton
          v-if="!batch"
          :name="liked ? 'function/liked' : 'function/like'"
          :size="20"
          :title="liked ? '取消喜欢' : '喜欢'"
          :color="liked ? 'var(--btn-icon-red)' : 'var(--btn-icon-color)'"
          @click="store.toggleLiked(entry.key)"
        />
        <span v-if="!batch" :class="styles.hoverOnly">
          <IconButton name="function/addinto" :size="20" title="下一首播放" @click="store.insertNext(entry)" />
        </span>
        <span v-if="canLocate" :class="styles.hoverOnly">
          <IconButton
            name="function/jump2playing"
            :size="18"
            title="回到来源页并定位"
            @click="emit('locate', entry)"
          />
        </span>
      </div>

      <div :class="[styles.durationCol, playingRow && styles.playingText]">{{ int2mmss(entry.duration) }}</div>
    </div>
  </div>
</template>
