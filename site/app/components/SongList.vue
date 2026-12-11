<script setup lang="ts">
/* 列表: 行委托, 细滚动条与右下角两枚悬浮按钮
 * 定位请求由宿主发起, 列表消费后清空 */
import {
  computed,
  getCurrentInstance,
  nextTick,
  onBeforeUnmount,
  onMounted,
  onUnmounted,
  ref,
  shallowRef,
  watch
} from "vue";
import { useApp } from "@/composables/useApp";
import { online } from "@/lib/online";
import { rememberScroll, recallScroll, hasScroll } from "@/lib/scrollMemo";
import type { Entry } from "@/lib/types";
import styles from "./list.module.css";

const props = defineProps<{
  listId: string;
  entries: Entry[];
  highlight?: string;
}>();

const emit = defineEmits<{ locate: [entry: Entry] }>();

const { store } = useApp();

/* 列表只关心三个切片: 定位请求, 当前曲目与播放态;
 * 直接订阅 store, 播放进度变化不会让每行重算 */
const pickSlice = () => {
  const one = store.getSnapshot();
  return { locate: one.locate, currentKey: one.currentKey, playing: one.playing };
};
const slice = shallowRef(pickSlice());
const stopStore = store.subscribe(() => {
  const next = pickSlice();
  const now = slice.value;
  if (now.locate !== next.locate || now.currentKey !== next.currentKey || now.playing !== next.playing) {
    slice.value = next;
  }
});

/* 曲库状态切片: 加载失败时列表要给出提示与重试入口, 口径与首页空态一致 */
const catalog = shallowRef({ fetching: online.fetching, loadState: online.loadState });
const syncCatalog = () => {
  const now = catalog.value;
  if (now.fetching !== online.fetching || now.loadState !== online.loadState) {
    catalog.value = { fetching: online.fetching, loadState: online.loadState };
  }
};
const stopOnline = online.subscribe(syncCatalog);

const failed = computed(() => catalog.value.loadState === 3);
const emptyTip = computed(() => {
  if (failed.value) {
    return "在线曲库加载失败, 点击重试";
  }
  /* 曲库未就绪时列表本就可能是空的, 直接说加载中, 不与真的没有歌曲混为一谈 */
  return catalog.value.loadState === 2 ? "暂无歌曲" : "正在加载在线曲库...";
});
const retryCatalog = () => {
  store.refreshCatalog();
};

const scrollRef = ref<HTMLElement | null>(null);
const scrollTop = ref(0);
const viewHeight = ref(0);

/* 监听器声明为 emit 后不进入 attrs, 这里读 vnode props 判断宿主是否接了定位回调 */
const instance = getCurrentInstance();
const hasLocate = instance?.vnode.props?.onLocate !== undefined;

let observer: ResizeObserver | null = null;

/* 消费定位请求: 目标行滚到视口中部并清空; 找不到目标条目时同样清空, 避免残留到下一次刷新 */
const consumeLocate = () => {
  const target = slice.value.locate;
  if (target === null || target.listId !== props.listId) {
    return;
  }
  const index = props.entries.findIndex((one) => one.key === target.key);
  const el = scrollRef.value;
  if (el !== null && index >= 0) {
    el.scrollTo({ top: Math.max(0, index * 60 - el.clientHeight / 2 + 30), behavior: "smooth" });
  }
  store.clearLocate();
};

/* 换列表或换页时清掉没人再等的封面请求:
 * 每个使用者自己的引用在 useCover 卸载时已经释放, 这里只撤无人持有的残项,
 * 不会把播放条或面板仍在用的同名封面一起取消;
 * 只能在 beforeUnmount 调用: unmounted 在 post 队列里, 那时新页已挂载并入队, 会连带撤掉新页的请求 */
const releaseQueuedCovers = () => {
  online.releaseUnownedCovers();
};

/* 列表滚动位置: 按列表标识各记一份, 切页与切列表离开时记下, 回来时还原;
 * 有定位请求时以定位为准, 不还原旧位置 */
const scrollKey = () => "list:" + props.listId;
let scrollRestored = false;
const restoreScroll = () => {
  const el = scrollRef.value;
  if (el === null || scrollRestored) {
    return;
  }
  const locate = slice.value.locate;
  if (locate !== null && locate.listId === props.listId) {
    scrollRestored = true;
    return;
  }
  const key = scrollKey();
  if (!hasScroll(key)) {
    scrollRestored = true;
    return;
  }
  const top = recallScroll(key);
  if (top > 0 && el.scrollHeight <= el.clientHeight) {
    return;
  }
  el.scrollTop = top;
  scrollTop.value = el.scrollTop;
  scrollRestored = true;
};
watch(
  () => props.entries,
  () => {
    void nextTick(restoreScroll);
  }
);

onMounted(() => {
  /* 定位请求可能在列表挂载前就已写入, 初始值不触发 watch, 挂载后主动消费一次 */
  void nextTick(consumeLocate);
  void nextTick(restoreScroll);
  const el = scrollRef.value;
  if (el === null) {
    return;
  }
  viewHeight.value = el.clientHeight;
  observer = new ResizeObserver(() => {
    viewHeight.value = el.clientHeight;
  });
  observer.observe(el);
});

onBeforeUnmount(() => {
  const el = scrollRef.value;
  if (el !== null) {
    rememberScroll(scrollKey(), el.scrollTop);
  }
  releaseQueuedCovers();
});

onUnmounted(() => {
  observer?.disconnect();
  observer = null;
  stopStore();
  stopOnline();
});

const onScroll = () => {
  scrollTop.value = scrollRef.value?.scrollTop ?? 0;
  rememberScroll(scrollKey(), scrollTop.value);
};

/* 只在搜索结果回跳时滚动定位, 普通单击选中不滚动列表 */
const locate = computed(() => slice.value.locate);
watch([locate, () => props.listId, () => props.entries], consumeLocate, { flush: "post" });

/* 列表标识变化即换了一份列表, 先撤掉上一份的排队请求再渲染新行, 并重新尝试还原滚动位置 */
watch(
  () => props.listId,
  () => {
    scrollRestored = false;
    releaseQueuedCovers();
    void nextTick(restoreScroll);
  }
);

const playingIndex = computed(() => {
  slice.value;
  return props.entries.findIndex((one) => one.key === slice.value.currentKey);
});
const rowTop = computed(() => playingIndex.value * 60);
const playingOutOfView = computed(
  () =>
    playingIndex.value >= 0 &&
    (rowTop.value + 60 <= scrollTop.value || rowTop.value >= scrollTop.value + viewHeight.value)
);

const jumpToPlaying = () => {
  store.select(props.listId, slice.value.currentKey);
  scrollRef.value?.scrollTo({ top: Math.max(0, playingIndex.value * 60 - 8), behavior: "smooth" });
};

const backToTop = () => {
  scrollRef.value?.scrollTo({ top: 0, behavior: "smooth" });
};
</script>

<template>
  <div :class="styles.listArea">
    <div :class="styles.listScroll" ref="scrollRef" @scroll="onScroll">
      <div v-if="entries.length === 0 && !failed" :class="styles.empty">{{ emptyTip }}</div>
      <SongRow
        v-for="(entry, index) in entries"
        :key="entry.key"
        :entry="entry"
        :index="index"
        :list-id="listId"
        :entries="entries"
        :highlight="highlight"
        :can-locate="hasLocate"
        @locate="emit('locate', $event)"
      />
      <div v-if="hasLocate" :class="styles.footer">
        {{ entries.length > 0 ? "共命中 " + entries.length + " 条" : "没有匹配的歌曲" }}
      </div>
    </div>
    <div
      v-if="entries.length === 0 && failed"
      :class="[styles.emptyTip, styles.emptyTipClickable]"
      role="button"
      tabindex="0"
      @click="retryCatalog"
      @keydown.enter.prevent="retryCatalog"
      @keydown.space.prevent="retryCatalog"
    >
      {{ emptyTip }}
    </div>
    <ScrollBar :target-ref="scrollRef" :deps="[entries.length]" />
    <div :class="styles.jumpColumn">
      <button v-if="playingOutOfView" type="button" :class="styles.jumpBtn" title="定位到当前播放" @click="jumpToPlaying">
        <Icon name="function/jump2playing" :size="20" color="currentColor" />
      </button>
      <button v-if="scrollTop >= 32" type="button" :class="styles.jumpBtn" title="回到顶部" @click="backToTop">
        <Icon name="function/jump2top" :size="20" color="currentColor" />
      </button>
    </div>
  </div>
</template>
