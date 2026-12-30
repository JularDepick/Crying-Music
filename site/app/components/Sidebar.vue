<script setup lang="ts">
/* 左侧栏: 拖动把手展开或收起, 窄屏下固定收起且只留图标入口 */
import { computed, ref } from "vue";
import type { CSSProperties } from "vue";
import type { RouteId } from "@/lib/types";
import { appInfo, authorInfo } from "@/lib/design";
import { useApp } from "@/composables/useApp";
import { useNarrow } from "@/composables/useNarrow";
import { useUser } from "@/composables/useUser";
import { levelIconOf, levelOf } from "@/lib/userSign";
import styles from "./shell.module.css";

const NAV: { id: RouteId; icon: string; label: string; short: string }[] = [
  { id: "home", icon: "leftsidebar/home", label: "首页推荐", short: "首页" },
  { id: "likedlist", icon: "leftsidebar/likedlist", label: "我的喜欢", short: "喜欢" },
  { id: "recentlist", icon: "leftsidebar/recentlist", label: "最近播放", short: "最近" }
];

/* 拖动状态: 起点横坐标与按下时的展开状态, 不参与渲染所以不用响应式 */
const drag = ref<{ x: number; spread: boolean } | null>(null);
const { state, store } = useApp();
const narrow = useNarrow();
const mobile = useNarrow(768);
const mobileNav = computed(() => (mobile.value ? NAV.filter((one) => one.id === "home") : NAV));
const spread = computed(() => state.value.ui.sidebarSpread && !narrow.value);
const { service: user, state: userState } = useUser();
const levelName = computed(() => levelIconOf(levelOf(userState.value.listen.totalSeconds)));
const userLabel = computed(() => userState.value.loggedIn ? userState.value.account.email : "未登录");
const openProfile = () => store.jump("profile");
const userActive = computed(() => state.value.page === "profile");

/* 窄屏下不允许展开, 把手也不渲染, 这里再兜一层避免误改状态 */
const onHandleDown = (event: PointerEvent) => {
  if (narrow.value) {
    return;
  }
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

/* 收起态宽度只有 75 像素, 三个图标要收窄间距才放得下, 理想做法是写进 shell.module.css */
const compactFoot: CSSProperties = { gap: "6px" };
</script>

<template>
  <aside :class="styles.sidebar">
    <div
      v-if="!narrow"
      :class="styles.sidebarHandle"
      title="拖动展开或收起左侧栏"
      @pointerdown="onHandleDown"
      @pointermove="onHandleMove"
      @pointerup="onHandleUp"
    />

    <nav :class="styles.nav">
      <button
        type="button"
        :title="spread ? undefined : (mobile ? '我的' : userLabel)"
        :class="[styles.userEntry, userActive && styles.navItemActive, !spread && styles.navCollapsed]"
        :aria-label="mobile ? '我的' : userLabel"
        :aria-current="userActive ? 'page' : undefined"
        @click="openProfile"
      >
        <img v-if="userState.loggedIn" :class="styles.userAvatar" :src="user.avatarSource(100)" alt="" />
        <span v-else :class="styles.userPlaceholder">未登录</span>
        <span v-if="spread" :class="styles.userInfo">
          <span :class="styles.userEmail">{{ userLabel }}</span>
          <span :class="styles.userLevel">
            <Icon :name="levelName" :size="28" color="var(--vip-red)" />
            <span>Lv.{{ levelOf(userState.listen.totalSeconds) }}</span>
          </span>
        </span>
        <span v-if="!spread && mobile" :class="styles.tabLabel">我的</span>
      </button>
      <button
        v-for="one in mobileNav"
        :key="one.id"
        type="button"
        :title="spread ? undefined : one.label"
        :class="[styles.navItem, state.page === one.id && styles.navItemActive, !spread && styles.navCollapsed]"
        :aria-current="state.page === one.id ? 'page' : undefined"
        @click="store.jump(one.id)"
      >
        <Icon
          :name="one.icon + (state.page === one.id ? '_ed' : '')"
          :size="25"
          :color="state.page === one.id ? 'var(--btn-hover-color)' : 'var(--btn-icon-color)'"
        />
        <span v-if="spread">{{ one.label }}</span>
        <span v-else-if="mobile" :class="styles.tabLabel">{{ one.short }}</span>
      </button>
    </nav>

    <div :class="[styles.foot, !spread && styles.footCollapsed]" :style="spread ? undefined : compactFoot">
      <!-- 窄屏不能展开, 展开按钮不渲染, 避免出现点了没反应的按钮 -->
      <IconButton
        v-if="!narrow"
        :name="spread ? 'leftsidebar/spreaded' : 'leftsidebar/spread'"
        :size="20"
        :title="spread ? '收起左侧栏' : '展开左侧栏'"
        @click="toggleSpread"
      />
      <!-- 设置与主题常驻侧栏底部, 窄屏与收起态也保持一步可达 -->
      <IconButton name="leftsidebar/settings" :size="20" title="设置" @click="openSettings" />
      <IconButton name="leftsidebar/theme" :size="20" title="主题" @click="openTheme" />
    </div>

    <div v-if="spread" :class="styles.brand" :title="appInfo.name + ' · ' + authorInfo.name">
      {{ appInfo.name }} · {{ authorInfo.name }}
    </div>
  </aside>
</template>
