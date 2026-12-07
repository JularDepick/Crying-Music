<script setup lang="ts">
/* 搜索结果页: 只由搜索进入, 不写界面状态; 头部可整份播放, 行内可回到来源页并定位 */
import { computed } from "vue";
import { useApp } from "@/composables/useApp";
import type { Entry, PageId } from "@/lib/types";
import styles from "./list.module.css";

const { state, store } = useApp();

/* 状态版本号: store 每次变更都会换新的 state 对象, 读一次即建立依赖 */
const bump = () => void state.value;

const result = computed(() => {
  bump();
  return state.value.result;
});
const entries = computed(() => result.value?.list ?? []);
const highlight = computed(() => result.value?.keyword);
const keywordText = computed(() => (result.value === null ? "" : "关键字 " + result.value.keyword));

/* 定位落点: 来源页有自己的曲目列表时回到该列表,
 * 其余来源页落到首页封面网格; 设置页与主题页没有列表,
 * 检索范围本身已退到首页曲库, 故落点同样是首页 */
const locateTargetOf = (origin: PageId): string => {
  if (origin === "likedlist" || origin === "recentlist") {
    return origin;
  }
  return "home";
};

/* 整份播放: 队列按命中顺序重建, 以首条为起点 */
const playAll = () => {
  if (entries.value.length === 0) {
    return;
  }
  void store.playAll(entries.value, entries.value[0].key);
};

/* 行内定位: 先回到来源页, 再选中目标条目并请求滚动到它;
 * 落点为首页而来源页不是首页时, 回退之后再跳到首页:
 * 来源页先入历史栈, 从首页返回仍能回到设置页或主题页 */
const onLocate = (entry: Entry) => {
  if (result.value === null) {
    return;
  }
  const origin = result.value.origin;
  const target = locateTargetOf(origin);
  store.back();
  if (target === "home" && origin !== "home") {
    store.jump("home");
  }
  store.select(target, entry.key);
  store.requestLocate(target, entry.key);
};
</script>

<template>
  <div :class="styles.page">
    <div :class="styles.header">
      <h1 :class="styles.title">搜索结果</h1>
      <div :class="styles.functionRow">
        <PillButton v-if="entries.length > 0" :width="100" @click="playAll">
          <Icon name="playerbar/play" :size="15" />播放全部
        </PillButton>
        <span :style="{ fontSize: '13px', color: 'var(--btn-icon-color)' }">{{ keywordText }}</span>
      </div>
    </div>
    <SongList list-id="result" :entries="entries" :highlight="highlight" @locate="onLocate" />
  </div>
</template>
