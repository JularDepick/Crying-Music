<script setup lang="ts">
/* 我的喜欢与最近播放: 数据源与批量动作不同, 其余结构一致, 合并为一份实现 */
import { computed, onUnmounted, shallowRef } from "vue";
import { useApp } from "@/composables/useApp";
import type { SortState } from "@/lib/store";
import type { PageId } from "@/lib/types";
import styles from "./list.module.css";

const props = defineProps<{ kind: "liked" | "recent" }>();

const { store } = useApp();

/* 列表标识与数据页在旧实现里取值相同, 这里保留两个名字以便逐行对照 */
const listId = computed(() => (props.kind === "liked" ? "likedlist" : "recentlist"));
const page = computed<PageId>(() => (props.kind === "liked" ? "likedlist" : "recentlist"));

/* 列表依赖: 持久列表, 勾选集合与批量开关;
 * 直接订阅 store 取切片, 播放进度变化不会重建整份列表 */
const EMPTY_SORT: SortState = { key: "", asc: true, step: -1 };

const pickDeps = () => {
  const one = store.getSnapshot();
  const id = listId.value;
  return {
    liked: one.liked,
    recent: one.recent,
    checked: one.checked,
    batch: one.batch[id] === true,
    sort: one.sort[id] ?? EMPTY_SORT
  };
};

const deps = shallowRef(pickDeps());

const sync = () => {
  const next = pickDeps();
  const now = deps.value;
  if (
    now.liked !== next.liked ||
    now.recent !== next.recent ||
    now.checked !== next.checked ||
    now.batch !== next.batch ||
    now.sort !== next.sort
  ) {
    deps.value = next;
  }
};

const stopStore = store.subscribe(sync);
onUnmounted(stopStore);

const entries = computed(() => {
  deps.value;
  return store.entriesFor(page.value);
});
const batch = computed(() => deps.value.batch);
const allChecked = computed(() => {
  deps.value;
  return store.isAllChecked(entries.value);
});
const checked = computed(() => {
  deps.value;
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
