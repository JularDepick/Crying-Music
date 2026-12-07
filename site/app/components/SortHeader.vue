<script setup lang="ts">
/* 排序表头: 曲名与歌手为四态循环按钮, 时长为独立切换 */
import { computed } from "vue";
import { useApp } from "@/composables/useApp";
import { design } from "@/lib/design";
import type { SortKey } from "@/lib/types";
import styles from "./list.module.css";

const props = defineProps<{ listId: string }>();

const { state, store } = useApp();
/* 读一次 state 建立依赖: store.sortOf 读普通字段, 不进响应式 */
const sort = computed(() => {
  state.value.sort;
  return store.sortOf(props.listId);
});
const ratios = design.listColumnRatios;
const step = computed(() => sort.value.step);
/* 第 0 到 1 步按曲名排, 第 2 到 3 步按歌手排 */
const nameKey = computed<SortKey>(() => (step.value >= 2 ? "singer" : "songname"));
const nameAsc = computed(() => (step.value < 0 ? true : step.value === 0 || step.value === 2));
const nameActive = computed(
  () => step.value >= 0 && sort.value.key === nameKey.value && sort.value.asc === nameAsc.value
);
const nameIcon = computed(() =>
  nameActive.value ? (nameAsc.value ? "listview/upsort" : "listview/downsort") : "listview/justsort"
);
const durationIcon = computed(() =>
  sort.value.key === "duration" ? (sort.value.asc ? "listview/upsort" : "listview/downsort") : "listview/justsort"
);
</script>

<template>
  <div :class="styles.sortHead">
    <div :class="styles.sortCol" :style="{ width: ratios[0] * 100 + '%' }">
      <button type="button" :class="[styles.sortBtn, styles.sortPad]" @click="store.cycleNameSort(listId)">
        {{ step >= 2 ? "歌手" : "歌名" }}<Icon :name="nameIcon" :size="10" color="var(--btn-icon-color)" />
      </button>
    </div>
    <div :class="styles.sortCol" :style="{ width: ratios[1] * 100 + '%' }">
      <button type="button" :class="styles.sortBtn" @click="store.setSort(listId, 'duration')">
        时长<Icon :name="durationIcon" :size="10" color="var(--btn-icon-color)" />
      </button>
    </div>
  </div>
</template>
