<script setup lang="ts">
/* 左侧栏: 拖动把手展开或收起, 窄屏下始终收起 */
import { computed, ref } from "vue";
import type { RouteId } from "@/lib/types";
import { appInfo, authorInfo } from "@/lib/design";
import { useApp } from "@/composables/useApp";
import { useNarrow } from "@/composables/useNarrow";
import styles from "./shell.module.css";

const NAV: { id: RouteId; icon: string; label: string }[] = [
  { id: "home", icon: "leftsidebar/home", label: "首页推荐" },
  { id: "likedlist", icon: "leftsidebar/likedlist", label: "我的喜欢" },
  { id: "recentlist", icon: "leftsidebar/recentlist", label: "最近播放" }
];

/* 拖动状态: 起点横坐标与按下时的展开状态, 不参与渲染所以不用响应式 */
const drag = ref<{ x: number; spread: boolean } | null>(null);
const { state, store } = useApp();
const narrow = useNarrow();
const spread = computed(() => state.value.ui.sidebarSpread && !narrow.value);

const onHandleDown = (event: PointerEvent) => {
  drag.value = { x: event.clientX, spread: spread.value };
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
};

/* 横向位移超过 12 像素才翻转展开状态, 与旧实现的阈值一致 */
const onHandleMove = (event: PointerEvent) => {
  const start = drag.value;
  if (start === null) {
    return;
  }
  const delta = event.clientX - start.x;
  if (delta < -12 && start.spread) {
    store.setSidebar(false);
    drag.value = null;
  } else if (delta > 12 && !start.spread) {
    store.setSidebar(true);
    drag.value = null;
  }
};

const onHandleUp = () => {
  drag.value = null;
};

const toggleSpread = () => store.setSidebar(!spread.value);
const openSettings = () => store.jump("settings");
const openTheme = () => store.jump("theme");
</script>

<template>
  <aside :class="styles.sidebar">
    <div
      :class="styles.sidebarHandle"
      title="拖动展开或收起左侧栏"
      @pointerdown="onHandleDown"
      @pointermove="onHandleMove"
      @pointerup="onHandleUp"
    />

    <nav :class="styles.nav">
      <button
        v-for="one in NAV"
        :key="one.id"
        type="button"
        :title="spread ? undefined : one.label"
        :class="[styles.navItem, state.page === one.id && styles.navItemActive, !spread && styles.navCollapsed]"
        @click="store.jump(one.id)"
      >
        <Icon
          :name="one.icon + (state.page === one.id ? '_ed' : '')"
          :size="25"
          :color="state.page === one.id ? 'var(--btn-hover-color)' : 'var(--btn-icon-color)'"
        />
        <span v-if="spread">{{ one.label }}</span>
      </button>
    </nav>

    <div :class="[styles.foot, !spread && styles.footCollapsed]">
      <IconButton
        :name="spread ? 'leftsidebar/spreaded' : 'leftsidebar/spread'"
        :size="20"
        :title="spread ? '收起左侧栏' : '展开左侧栏'"
        @click="toggleSpread"
      />
      <template v-if="spread">
        <IconButton name="leftsidebar/settings" :size="20" title="设置" @click="openSettings" />
        <IconButton name="leftsidebar/theme" :size="20" title="主题" @click="openTheme" />
      </template>
    </div>

    <div v-if="spread" :class="styles.brand" :title="appInfo.name + ' · ' + authorInfo.name">
      {{ appInfo.name }} · {{ authorInfo.name }}
    </div>
  </aside>
</template>
