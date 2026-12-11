<script setup lang="ts">
/* 首页推荐: 在线曲库封面网格, 四档排序, 播放全部与刷新, 两枚悬浮按钮 */
import {
  computed,
  defineComponent,
  h,
  nextTick,
  onBeforeUnmount,
  onMounted,
  onUnmounted,
  ref,
  shallowRef,
  watch,
  type PropType
} from "vue";
import { useApp } from "@/composables/useApp";
import { useCover } from "@/composables/useCover";
import { online } from "@/lib/online";
import { design } from "@/lib/design";
import { rememberScroll, recallScroll, hasScroll } from "@/lib/scrollMemo";
import type { SortState } from "@/lib/store";
import type { Entry } from "@/lib/types";
import Icon from "./Icon.vue";
import PlayingBars from "./PlayingBars.vue";
import styles from "./list.module.css";

const { store } = useApp();

/* 首页列表依赖: 曲库行, 排序档位, 首页列表排序与勾选喜欢;
 * 直接订阅 store 取切片, 播放进度与封面到货都不会让 entries 重算 */
const EMPTY_SORT: SortState = { key: "", asc: true, step: -1 };

const homeDeps = shallowRef({
  rows: online.rows,
  step: store.getSnapshot().homeSort,
  list: store.getSnapshot().sort.home ?? EMPTY_SORT,
  liked: store.getSnapshot().liked,
  checked: store.getSnapshot().checked
});

/* 播放切片: 当前曲目与播放态, 供卡片高亮与定位按钮 */
const playback = shallowRef({ key: store.getSnapshot().currentKey, playing: store.getSnapshot().playing });

/* 定位切片: 搜索结果回跳写入的定位请求, 由本页消费后清空;
 * 与播放切片分开, 播放进度变化不会牵动定位 */
const locate = shallowRef(store.getSnapshot().locate);

/* 选中切片: 本页列表记下的选中条目, 供卡片渲染命中高亮 */
const pickedKey = shallowRef(store.getSnapshot().selected["home"] ?? "");

/* 曲库加载切片: 刷新中与加载结果, 供刷新按钮与空态提示 */
const catalog = shallowRef({ fetching: online.fetching, loadState: online.loadState });

const sync = () => {
  const one = store.getSnapshot();
  const deps = homeDeps.value;
  const list = one.sort.home ?? EMPTY_SORT;
  if (
    deps.rows !== online.rows ||
    deps.step !== one.homeSort ||
    deps.list !== list ||
    deps.liked !== one.liked ||
    deps.checked !== one.checked
  ) {
    homeDeps.value = { rows: online.rows, step: one.homeSort, list, liked: one.liked, checked: one.checked };
  }
  const play = playback.value;
  if (play.key !== one.currentKey || play.playing !== one.playing) {
    playback.value = { key: one.currentKey, playing: one.playing };
  }
  if (locate.value !== one.locate) {
    locate.value = one.locate;
  }
  const selectedKey = one.selected["home"] ?? "";
  if (pickedKey.value !== selectedKey) {
    pickedKey.value = selectedKey;
  }
  const load = catalog.value;
  if (load.fetching !== online.fetching || load.loadState !== online.loadState) {
    catalog.value = { fetching: online.fetching, loadState: online.loadState };
  }
};

const stopStore = store.subscribe(sync);
const stopOnline = online.subscribe(sync);

const entries = computed(() => {
  homeDeps.value;
  return store.entriesFor("home");
});
const step = computed(() => homeDeps.value.step);
const label = computed(() => (step.value === 1 || step.value === 2 ? "歌名" : "歌手"));
const up = computed(() => step.value === 1 || step.value === 3);
const fetching = computed(() => catalog.value.fetching);
const failed = computed(() => catalog.value.loadState === 3);
const tip = computed(() => {
  if (failed.value) {
    return "在线曲库加载失败, 点击重试";
  }
  return catalog.value.loadState === 2 ? "在线曲库暂无曲目" : "正在加载在线曲库...";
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
onBeforeUnmount(() => {
  /* 切页时撤销上一页仍在排队的封面请求, 避免队列继续排空;
   * 放在 beforeUnmount: unmounted 在 post 队列里, 那时新页已挂载并入队 */
  releaseQueuedCovers();
});
onUnmounted(() => {
  observer?.disconnect();
  observer = null;
  stopStore();
  stopOnline();
});

/* 当前播放所在行: 用于判断是否滚出视口以及定位跳转 */
const playingIndex = computed(() => entries.value.findIndex((one) => one.key === playback.value.key));
const rowPitch = design.homeCardWidth + 54;
const rowTop = computed(() =>
  playingIndex.value >= 0 ? Math.floor(playingIndex.value / columns.value) * rowPitch : -1
);
const playingOutOfView = computed(
  () =>
    playingIndex.value >= 0 &&
    (rowTop.value + rowPitch <= scrollTop.value || rowTop.value >= scrollTop.value + viewHeight.value)
);

/* 切页清扫: 每个卡片自己的引用在 useCover 卸载时已经释放,
 * 这里只清掉没人再等的排队请求, 不会连带取消播放条或面板仍在用的同名封面 */
const releaseQueuedCovers = () => {
  online.releaseUnownedCovers();
};

/* 消费定位请求: 按下标换算出卡片所在行与列, 把网格滚到该卡片居中并清空;
 * 行乘以行距, 列乘以卡片宽度加间距, 均以卡片中心对准视口中心;
 * 找不到目标条目时同样清空, 避免残留到下一次刷新 */
const consumeLocate = () => {
  const target = locate.value;
  if (target === null || target.listId !== "home") {
    return;
  }
  const index = entries.value.findIndex((one) => one.key === target.key);
  const el = scrollRef.value;
  if (el !== null && index >= 0) {
    /* 列数来自 ResizeObserver 实测, 退回 1 时至少保证行换算可用 */
    const perRow = Math.max(1, columns.value);
    const colPitch = design.homeCardWidth + design.homeCardSpacing;
    const row = Math.floor(index / perRow);
    const col = index % perRow;
    /* 网格内层相对滚动区的起点偏移, 列方向通常不溢出, 溢出时同样居中 */
    const originX = innerRef.value?.offsetLeft ?? 0;
    const originY = innerRef.value?.offsetTop ?? 0;
    el.scrollTo({
      top: Math.max(0, originY + row * rowPitch + rowPitch / 2 - el.clientHeight / 2),
      left: Math.max(0, originX + col * colPitch + design.homeCardWidth / 2 - el.clientWidth / 2),
      behavior: "smooth"
    });
  }
  store.clearLocate();
};

/* 网格滚动位置: 切页离开时记下, 回来时还原; 内容还没到时等条目到位再还原 */
const SCROLL_KEY = "home-grid";
let scrollRestored = false;
const restoreScroll = () => {
  const el = scrollRef.value;
  if (el === null || scrollRestored) {
    return;
  }
  if (!hasScroll(SCROLL_KEY)) {
    scrollRestored = true;
    return;
  }
  const top = recallScroll(SCROLL_KEY);
  /* 内容高度还不够时先还原不出来, 等条目变化再试 */
  if (top > 0 && el.scrollHeight <= el.clientHeight) {
    return;
  }
  el.scrollTop = top;
  scrollTop.value = el.scrollTop;
  scrollRestored = true;
};
onMounted(() => {
  void nextTick(restoreScroll);
});
watch(
  () => entries.value.length,
  () => {
    void nextTick(restoreScroll);
  }
);
onBeforeUnmount(() => {
  const el = scrollRef.value;
  if (el !== null) {
    rememberScroll(SCROLL_KEY, el.scrollTop);
  }
});

/* 只在定位请求变化时滚动网格, 普通单击卡片不滚动; 等渲染完成再换算行高 */
watch(locate, consumeLocate, { flush: "post" });

/* 定位请求可能在首页挂载前就已写入, 初始值不触发 watch, 挂载后主动消费一次 */
onMounted(() => {
  void nextTick(consumeLocate);
});

const onScroll = (event: Event) => {
  scrollTop.value = (event.currentTarget as HTMLDivElement).scrollTop;
  /* 滚动即记: 关闭与切页都不必再靠卸载时机 */
  rememberScroll(SCROLL_KEY, scrollTop.value);
};
const playAll = () => {
  void store.playAll(entries.value, entries.value[0].key);
};
const refresh = () => {
  store.refreshCatalog();
};
const onEmptyClick = () => {
  if (failed.value) {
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
 * 每张卡要各自取封面, 故用渲染函数承载;
 * 播放态由页面级切片经 props 传入, 卡片自身不再读整个 state */
const Card = defineComponent({
  name: "HomeCard",
  props: {
    entry: { type: Object as PropType<Entry>, required: true },
    entries: { type: Array as PropType<Entry[]>, required: true },
    activeKey: { type: String, required: true },
    playing: { type: Boolean, required: true },
    /* 选中标记: 搜索结果回跳定位到的卡片, 复用现有遮罩类做高亮 */
    picked: { type: Boolean, required: true }
  },
  setup(props) {
    /* 观察元素由渲染函数挂到卡片根节点, 进入可视才请求封面;
     * 回调身份保持稳定, 否则每次重渲染都会先解绑再绑定 */
    const host = shallowRef<Element | null>(null);
    const bindHost = (el: unknown) => {
      host.value = el instanceof Element ? el : null;
    };
    const cover = useCover(() => props.entry, host);
    const playingRow = computed(() => props.activeKey === props.entry.key);
    const title = computed(() => (playingRow.value && props.playing ? "暂停" : "播放"));
    const onPlay = () => {
      if (playingRow.value) {
        store.togglePlay();
        return;
      }
      store.playRow(props.entry, props.entries);
    };
    return () =>
      h(
        "div",
        {
          ref: bindHost,
          class: [styles.card, playingRow.value ? styles.cardPlaying : ""]
        },
        [
          h("div", { class: styles.cardCover }, [
            h("img", { class: styles.cardImg, src: cover.value, alt: "", loading: "lazy", decoding: "async" }),
            /* 选中的卡片沿用悬停与播放的遮罩类, 不新增样式文件 */
            h("span", {
              class: [styles.cardMask, playingRow.value || props.picked ? styles.cardMaskOn : ""]
            }),
            h("button", { type: "button", class: styles.cardPlay, title: title.value, onClick: onPlay }, [
              h(Icon, {
                name: playingRow.value && props.playing ? "playerbar/pause" : "playerbar/play",
                size: 54,
                color: "#fff"
              })
            ]),
            h("span", { class: styles.cardBars }, [h(PlayingBars, { active: props.playing, size: 54 })])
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
        ]
      );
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
          <Card
            v-for="entry in entries"
            :key="entry.key"
            :entry="entry"
            :entries="entries"
            :active-key="playback.key"
            :playing="playback.playing"
            :picked="pickedKey === entry.key"
          />
        </div>
      </div>
      <div
        v-if="entries.length === 0"
        :class="[styles.emptyTip, failed && styles.emptyTipClickable]"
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
