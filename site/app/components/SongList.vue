<script setup lang="ts">
/* 列表: 行委托, 细滚动条与右下角两枚悬浮按钮
 * 定位请求由宿主发起, 列表消费后清空 */
import { computed, getCurrentInstance, onMounted, onUnmounted, ref, watch } from "vue";
import { useApp } from "@/composables/useApp";
import type { Entry } from "@/lib/types";
import styles from "./list.module.css";

const props = defineProps<{
  listId: string;
  entries: Entry[];
  highlight?: string;
}>();

const emit = defineEmits<{ locate: [entry: Entry] }>();

const { state, store } = useApp();
const scrollRef = ref<HTMLElement | null>(null);
const scrollTop = ref(0);
const viewHeight = ref(0);

/* 监听器声明为 emit 后不进入 attrs, 这里读 vnode props 判断宿主是否接了定位回调 */
const instance = getCurrentInstance();
const hasLocate = instance?.vnode.props?.onLocate !== undefined;

let observer: ResizeObserver | null = null;

onMounted(() => {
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

onUnmounted(() => {
  observer?.disconnect();
  observer = null;
});

const onScroll = () => {
  scrollTop.value = scrollRef.value?.scrollTop ?? 0;
};

/* 只在搜索结果回跳时滚动定位, 普通单击选中不滚动列表 */
const locate = computed(() => state.value.locate);
watch(
  [locate, () => props.listId, () => props.entries],
  ([target, listId, list]) => {
    if (target === null || target.listId !== listId) {
      return;
    }
    const index = list.findIndex((one) => one.key === target.key);
    const el = scrollRef.value;
    if (el !== null && index >= 0) {
      el.scrollTo({ top: Math.max(0, index * 60 - el.clientHeight / 2 + 30), behavior: "smooth" });
    }
    store.clearLocate();
  },
  { flush: "post" }
);

const playingIndex = computed(() => props.entries.findIndex((one) => one.key === state.value.currentKey));
const rowTop = computed(() => playingIndex.value * 60);
const playingOutOfView = computed(
  () =>
    playingIndex.value >= 0 &&
    (rowTop.value + 60 <= scrollTop.value || rowTop.value >= scrollTop.value + viewHeight.value)
);

const jumpToPlaying = () => {
  store.select(props.listId, state.value.currentKey);
  scrollRef.value?.scrollTo({ top: Math.max(0, playingIndex.value * 60 - 8), behavior: "smooth" });
};

const backToTop = () => {
  scrollRef.value?.scrollTo({ top: 0, behavior: "smooth" });
};
</script>

<template>
  <div :class="styles.listArea">
    <div :class="styles.listScroll" ref="scrollRef" @scroll="onScroll">
      <div v-if="entries.length === 0" :class="styles.empty">暂无歌曲</div>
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
