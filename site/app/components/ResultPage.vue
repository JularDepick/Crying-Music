<script setup lang="ts">
/* 搜索结果页: 只由搜索进入, 不写界面状态; 行内可回到来源页并定位 */
import { computed } from "vue";
import { useApp } from "@/composables/useApp";
import type { Entry } from "@/lib/types";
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

/* 行内定位: 先回到来源页, 再选中并请求滚动到该行 */
const onLocate = (entry: Entry) => {
  if (result.value === null) {
    return;
  }
  const target = result.value.origin;
  store.back();
  store.select(target, entry.key);
  store.requestLocate(target, entry.key);
};
</script>

<template>
  <div :class="styles.page">
    <div :class="styles.header">
      <h1 :class="styles.title">搜索结果</h1>
      <div :class="styles.functionRow">
        <span :style="{ fontSize: '13px', color: 'var(--btn-icon-color)' }">{{ keywordText }}</span>
      </div>
    </div>
    <SongList list-id="result" :entries="entries" :highlight="highlight" @locate="onLocate" />
  </div>
</template>
