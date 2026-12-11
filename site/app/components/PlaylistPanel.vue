<script setup lang="ts">
/* 播放列表面板: 主界面与歌词页各一份实例, 头部开关由宿主给出 */
import { computed, getCurrentInstance, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useApp } from "@/composables/useApp";
import { rememberScroll, recallScroll, hasScroll } from "@/lib/scrollMemo";
import type { Entry } from "@/lib/types";
import styles from "./player.module.css";

const props = defineProps<{ variant: "main" | "lyrics" }>();

const emit = defineEmits<{ close: [] }>();

const { state, store } = useApp();
const listRef = ref<HTMLElement | null>(null);
const scrollTop = ref(0);
const currentIndex = computed(() => state.value.queue.findIndex((one) => one.key === state.value.currentKey));
const selectedKey = computed(() => state.value.selected["playlist"] ?? "");

/* 监听器声明为 emit 后不进入 attrs, 这里读 vnode props 判断宿主是否给了收起回调 */
const instance = getCurrentInstance();
const hasClose = instance?.vnode.props?.onClose !== undefined;

const scrollToRow = (index: number) => {
  const el = listRef.value;
  if (el === null || index < 0) {
    return;
  }
  el.scrollTo({ top: Math.max(0, index * 60 - 8), behavior: "smooth" });
};

/* 行高固定 60, 用视口与滚动位置判断某行是否已在视野外 */
const rowOutOfView = (index: number): boolean => {
  const el = listRef.value;
  if (el === null || index < 0) {
    return false;
  }
  const top = index * 60;
  const bottom = top + 60;
  return bottom <= el.scrollTop || top >= el.scrollTop + el.clientHeight;
};

/* 面板滚轮与点击不冒泡给宿主 */
const stopEvent = (event: Event) => {
  event.stopPropagation();
};

const onScroll = () => {
  scrollTop.value = listRef.value?.scrollTop ?? 0;
};

const onSelect = (entry: Entry) => {
  store.select("playlist", entry.key);
};

/* 当前播放行被双击时直接返回, 与列表行和桌面端保持一致, 不重播也不把进度归零 */
const onPlay = (entry: Entry) => {
  if (entry.key === store.getSnapshot().currentKey) {
    return;
  }
  store.select("playlist", entry.key);
  void store.playEntry(entry);
};

const onRemove = (entry: Entry) => {
  store.removeFromQueue(entry.key);
};

const jumpToPlaying = () => {
  store.select("playlist", state.value.currentKey);
  scrollToRow(currentIndex.value);
};

const backToTop = () => {
  listRef.value?.scrollTo({ top: 0, behavior: "smooth" });
};

/* 当前曲目切换时把对应行滚进视野, 只在播放中滚动 */
const scrollCurrent = () => {
  if (currentIndex.value >= 0 && state.value.playing) {
    scrollToRow(currentIndex.value);
  }
};

/* 面板滚动位置: 主界面与歌词页两份面板各记一份, 关闭再打开时回到离开的位置;
 * 没记过时才跟随当前播放行 */
const scrollKey = () => "playlist-panel:" + props.variant;
let scrollRestored = false;
const restoreScroll = () => {
  const el = listRef.value;
  if (el === null || scrollRestored) {
    return;
  }
  const key = scrollKey();
  if (!hasScroll(key)) {
    return;
  }
  el.scrollTop = recallScroll(key);
  scrollTop.value = el.scrollTop;
  scrollRestored = true;
};

watch(() => state.value.currentKey, scrollCurrent, { flush: "post" });
onMounted(() => {
  /* 有记过位置就还原, 否则跟随当前播放行 */
  void nextTick(() => {
    restoreScroll();
    if (scrollRestored !== true) {
      scrollCurrent();
    }
  });
});
onBeforeUnmount(() => {
  const el = listRef.value;
  if (el !== null) {
    rememberScroll(scrollKey(), el.scrollTop);
  }
});
</script>

<template>
  <div :class="[styles.panel, variant === 'lyrics' && styles.panelLyrics]" @click="stopEvent" @wheel="stopEvent">
    <div :class="styles.panelHead">
      <span :class="styles.panelTitle">播放列表</span>
      <span :class="styles.panelCount">共 {{ state.queue.length }} 首</span>
      <ConfirmButton
        v-if="variant === 'main'"
        label="清空列表"
        confirm-label="确认清空"
        :width="80"
        @confirm="store.clearQueue()"
      />
      <IconButton v-if="hasClose" name="function/close" :size="16" title="收起面板" @click="emit('close')" />
    </div>

    <div :class="styles.panelListWrap">
      <div :class="styles.panelList" ref="listRef" @scroll="onScroll">
        <div v-if="state.queue.length === 0" :class="styles.panelEmpty">播放列表为空</div>
        <PanelRow
          v-for="(entry, index) in state.queue"
          :key="entry.key + ':' + index"
          :entry="entry"
          :index="index"
          :playing-key="state.currentKey"
          :playing="state.playing"
          :selected="selectedKey === entry.key"
          @select="onSelect(entry)"
          @play="onPlay(entry)"
          @remove="onRemove(entry)"
        />
      </div>
      <ScrollBar :target-ref="listRef" :deps="[state.queue.length]" />
      <div :class="styles.panelJump">
        <button
          v-if="rowOutOfView(currentIndex) && currentIndex >= 0"
          type="button"
          :class="styles.jumpBtn"
          title="定位到当前播放"
          @click="jumpToPlaying"
        >
          <Icon name="function/jump2playing" :size="20" color="currentColor" />
        </button>
        <button v-if="scrollTop > 0" type="button" :class="styles.jumpBtn" title="回到顶部" @click="backToTop">
          <Icon name="function/jump2top" :size="20" color="currentColor" />
        </button>
      </div>
    </div>
  </div>
</template>
