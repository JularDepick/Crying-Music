<script setup lang="ts">
/* 首页推荐: 在线曲库封面网格, 四档排序, 播放全部与刷新, 两枚悬浮按钮 */
import { computed, defineComponent, h, onMounted, onUnmounted, ref, type PropType } from "vue";
import { useApp } from "@/composables/useApp";
import { useCover } from "@/composables/useCover";
import { online } from "@/lib/online";
import { design } from "@/lib/design";
import type { Entry } from "@/lib/types";
import Icon from "./Icon.vue";
import PlayingBars from "./PlayingBars.vue";
import styles from "./list.module.css";

const { state, store } = useApp();

/* 状态版本号: store 每次变更都会换新的 state 对象, 读一次即建立依赖 */
const bump = () => void state.value;

const entries = computed(() => {
  bump();
  return store.entriesFor("home");
});
const step = computed(() => state.value.homeSort);
const label = computed(() => (step.value === 1 || step.value === 2 ? "歌名" : "歌手"));
const up = computed(() => step.value === 1 || step.value === 3);
const fetching = computed(() => {
  bump();
  return online.fetching;
});
const tip = computed(() => {
  bump();
  if (online.loadState === 3) {
    return "在线曲库加载失败, 点击重试";
  }
  return online.loadState === 2 ? "在线曲库暂无曲目" : "正在加载在线曲库...";
});

const scrollRef = ref<HTMLDivElement | null>(null);
const innerRef = ref<HTMLDivElement | null>(null);
const scrollTop = ref(0);
const viewHeight = ref(0);
const columns = ref(1);

/* 视图尺寸与列数: 观察滚动区与内层宽度, 按卡片宽度与间距折算列数 */
let observer: ResizeObserver | null = null;
onMounted(() => {
  const el = scrollRef.value;
  const inner = innerRef.value;
  if (el === null || inner === null) {
    return;
  }
  const update = () => {
    viewHeight.value = el.clientHeight;
    const width = inner.clientWidth;
    columns.value = Math.max(
      1,
      Math.floor((width + design.homeCardSpacing) / (design.homeCardWidth + design.homeCardSpacing))
    );
  };
  update();
  observer = new ResizeObserver(update);
  observer.observe(el);
  observer.observe(inner);
});
onUnmounted(() => {
  observer?.disconnect();
  observer = null;
});

/* 当前播放所在行: 用于判断是否滚出视口以及定位跳转 */
const playingIndex = computed(() => {
  bump();
  return entries.value.findIndex((one) => one.key === state.value.currentKey);
});
const rowPitch = design.homeCardWidth + 54;
const rowTop = computed(() =>
  playingIndex.value >= 0 ? Math.floor(playingIndex.value / columns.value) * rowPitch : -1
);
const playingOutOfView = computed(
  () =>
    playingIndex.value >= 0 &&
    (rowTop.value + rowPitch <= scrollTop.value || rowTop.value >= scrollTop.value + viewHeight.value)
);

const onScroll = (event: Event) => {
  scrollTop.value = (event.currentTarget as HTMLDivElement).scrollTop;
};
const playAll = () => {
  void store.playAll(entries.value, entries.value[0].key);
};
const refresh = () => {
  store.refreshCatalog();
};
const onEmptyClick = () => {
  if (online.loadState === 3) {
    store.refreshCatalog();
  }
};
const jumpToPlaying = () => {
  scrollRef.value?.scrollTo({ top: Math.max(0, rowTop.value - 8), behavior: "smooth" });
};
const jumpToTop = () => {
  scrollRef.value?.scrollTo({ top: 0, behavior: "smooth" });
};

/* 卡片: 单条推荐, 封面, 播放遮罩与播放中的曲名歌手;
 * 每张卡要各自取封面, 故用渲染函数承载, 状态与 store 复用页面级的实例 */
const Card = defineComponent({
  name: "HomeCard",
  props: {
    entry: { type: Object as PropType<Entry>, required: true },
    entries: { type: Array as PropType<Entry[]>, required: true }
  },
  setup(props) {
    const cover = useCover(() => props.entry);
    const playingRow = computed(() => state.value.currentKey === props.entry.key);
    const title = computed(() => (playingRow.value && state.value.playing ? "暂停" : "播放"));
    const onPlay = () => {
      if (playingRow.value) {
        store.togglePlay();
        return;
      }
      store.playRow(props.entry, props.entries);
    };
    return () =>
      h("div", { class: [styles.card, playingRow.value ? styles.cardPlaying : ""] }, [
        h("div", { class: styles.cardCover }, [
          h("img", { class: styles.cardImg, src: cover.value, alt: "", loading: "lazy", decoding: "async" }),
          h("span", { class: [styles.cardMask, playingRow.value ? styles.cardMaskOn : ""] }),
          h("button", { type: "button", class: styles.cardPlay, title: title.value, onClick: onPlay }, [
            h(Icon, {
              name: playingRow.value && state.value.playing ? "playerbar/pause" : "playerbar/play",
              size: 54,
              color: "#fff"
            })
          ]),
          h("span", { class: styles.cardBars }, [h(PlayingBars, { active: state.value.playing, size: 54 })])
        ]),
        h(
          "span",
          { class: [styles.cardName, playingRow.value ? styles.cardPlayingText : ""], title: props.entry.songname },
          props.entry.songname
        ),
        h(
          "span",
          { class: [styles.cardSinger, playingRow.value ? styles.cardPlayingText : ""], title: props.entry.singer },
          props.entry.singer
        )
      ]);
  }
});
</script>

<template>
  <div :class="styles.page">
    <div :class="styles.header">
      <h1 :class="styles.title">首页推荐</h1>
      <div :class="styles.functionRow">
        <PillButton v-if="entries.length > 0" :width="100" @click="playAll">
          <Icon name="playerbar/play" :size="15" />播放全部
        </PillButton>
        <PillButton :width="80" :active="step !== 1" @click="store.cycleHomeSort()">
          {{ label }}
          <Icon :name="up ? 'listview/upsort' : 'listview/downsort'" :size="10" color="var(--btn-icon-color)" />
        </PillButton>
        <PillButton :width="80" :disabled="fetching" @click="refresh">
          <Icon name="topnavbar/refresh" :size="15" />刷新
        </PillButton>
      </div>
    </div>

    <div :class="styles.gridHost">
      <div ref="scrollRef" :class="styles.grid" @scroll="onScroll">
        <div ref="innerRef" :class="styles.gridInner">
          <Card v-for="entry in entries" :key="entry.key" :entry="entry" :entries="entries" />
        </div>
      </div>
      <div
        v-if="entries.length === 0"
        :class="[styles.emptyTip, online.loadState === 3 && styles.emptyTipClickable]"
        @click="onEmptyClick"
      >
        {{ tip }}
      </div>
      <div :class="styles.jumpColumn">
        <button
          v-if="playingOutOfView"
          type="button"
          :class="styles.jumpBtn"
          title="定位到当前播放"
          @click="jumpToPlaying"
        >
          <Icon name="function/jump2playing" :size="20" color="currentColor" />
        </button>
        <button v-if="scrollTop > 0" type="button" :class="styles.jumpBtn" title="回到顶部" @click="jumpToTop">
          <Icon name="function/jump2top" :size="20" color="currentColor" />
        </button>
      </div>
      <ScrollBar :target-ref="scrollRef" :deps="[entries.length]" />
    </div>
  </div>
</template>
