<script setup lang="ts">
/* 我的喜欢与最近播放: 数据源与批量动作不同, 其余结构一致, 合并为一份实现 */
import { computed } from "vue";
import { useApp } from "@/composables/useApp";
import type { PageId } from "@/lib/types";
import styles from "./list.module.css";

const props = defineProps<{ kind: "liked" | "recent" }>();

const { state, store } = useApp();

/* 状态版本号: store 每次变更都会换新的 state 对象, 读一次即建立依赖 */
const bump = () => void state.value;

/* 列表标识与数据页在旧实现里取值相同, 这里保留两个名字以便逐行对照 */
const listId = computed(() => (props.kind === "liked" ? "likedlist" : "recentlist"));
const page = computed<PageId>(() => (props.kind === "liked" ? "likedlist" : "recentlist"));
const entries = computed(() => {
  bump();
  return store.entriesFor(page.value);
});
const batch = computed(() => {
  bump();
  return store.batchOf(listId.value);
});
const allChecked = computed(() => {
  bump();
  return store.isAllChecked(entries.value);
});
const checked = computed(() => {
  bump();
  return store.checkedEntries(entries.value);
});

const playAll = () => {
  if (entries.value.length === 0) {
    return;
  }
  const start = store.selectionOf(listId.value) || entries.value[0].key;
  void store.playAll(entries.value, start);
};

/* 批量移除: 未勾选时只提示, 不进入确认流程 */
const removeChecked = () => {
  if (checked.value.length === 0) {
    store.showToast("未勾选任何歌曲");
    return;
  }
  const keys = checked.value.map((one) => one.key);
  if (props.kind === "liked") {
    store.removeLiked(keys);
  } else {
    store.removeRecent(keys);
  }
  store.setBatch(listId.value, false);
};
</script>

<template>
  <div :class="styles.page">
    <div :class="styles.header">
      <h1 :class="styles.title">{{ kind === "liked" ? "我的喜欢" : "最近播放" }}</h1>
      <div :class="styles.functionRow">
        <PillButton :width="80" @click="playAll">
          <Icon name="playerbar/play" :size="15" />播放
        </PillButton>
        <PillButton :width="80" :active="batch" @click="store.setBatch(listId, !batch)">
          <Icon name="function/batch" :size="15" />{{ batch ? "取消" : "批量" }}
        </PillButton>
        <template v-if="batch">
          <PillButton :width="80" @click="store.setAllChecked(entries, !allChecked)">
            <Icon name="function/check_mark" :size="15" />{{ allChecked ? "取消全选" : "全选" }}
          </PillButton>
          <ConfirmButton
            :width="100"
            :label="kind === 'liked' ? '取消喜欢' : '移除记录'"
            :confirm-label="kind === 'liked' ? '确认取消' : '确认移除'"
            icon-name="function/delete"
            @confirm="removeChecked"
          />
        </template>
      </div>
    </div>
    <SortHeader :list-id="listId" />
    <SongList :list-id="listId" :entries="entries" />
  </div>
</template>
