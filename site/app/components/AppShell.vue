<script setup lang="ts">
/* 单页应用外壳: 侧栏, 顶栏, 页面, 播放栏, 播放列表面板, 歌词页与全局反馈 */
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from "vue";
import { design } from "@/lib/design";
import { themeVars } from "@/lib/theme";
import { useApp } from "@/composables/useApp";
import { useNarrow } from "@/composables/useNarrow";
import styles from "./shell.module.css";

const { store } = useApp();
const mounted = ref(false);
const lyricsOpen = ref(false);
const panelOpen = ref(false);
const narrow = useNarrow();

/* 外壳切片: 页面, 主题偏好, 加载进度与全局提示;
 * 直接订阅 store 取字段, 播放中每秒一次的位置 patch 不会让整个外壳重渲染 */
const pickShell = () => {
  const one = store.getSnapshot();
  return {
    page: one.page,
    themeId: one.ui.themeId,
    lyricsFont: one.ui.lyricsFont,
    spread: one.ui.sidebarSpread,
    loadingUsing: one.loading.using,
    loadingValue: one.loading.value,
    toast: one.toast
  };
};
const shell = shallowRef(pickShell());
const stopShell = store.subscribe(() => {
  const next = pickShell();
  const now = shell.value;
  if (
    now.page !== next.page ||
    now.themeId !== next.themeId ||
    now.lyricsFont !== next.lyricsFont ||
    now.spread !== next.spread ||
    now.loadingUsing !== next.loadingUsing ||
    now.loadingValue !== next.loadingValue ||
    now.toast !== next.toast
  ) {
    shell.value = next;
  }
});

/* 播放列表面板: 区域外点击与 Escape 收起, 播放条上的开关按钮豁免 */
let panelListeners: (() => void) | null = null;
const bindPanel = () => {
  const onDown = (event: PointerEvent) => {
    const el = event.target as Element | null;
    if (el === null) {
      return;
    }
    if (el.closest("[data-panel-host]") !== null || el.closest("[data-playerbar]") !== null) {
      return;
    }
    panelOpen.value = false;
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      panelOpen.value = false;
    }
  };
  document.addEventListener("pointerdown", onDown);
  window.addEventListener("keydown", onKey);
  panelListeners = () => {
    document.removeEventListener("pointerdown", onDown);
    window.removeEventListener("keydown", onKey);
    panelListeners = null;
  };
};
const unbindPanel = () => {
  panelListeners?.();
};

watch(panelOpen, (open) => {
  if (open) {
    bindPanel();
  } else {
    unbindPanel();
  }
});

watch(
  () => shell.value.page,
  () => {
    panelOpen.value = false;
  }
);

/* 全局快捷键: 输入框聚焦时不响应; 空格默认滚动被拦掉 */
const isTyping = (target: EventTarget | null): boolean => {
  const el = target as HTMLElement | null;
  if (el === null) {
    return false;
  }
  const tag = el.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || el.isContentEditable;
};

/* 可交互控件: 空格在这些元素上有原生激活语义, 全局快捷键让位给浏览器 */
const CONTROL_SELECTOR =
  "button, a[href], input, textarea, select, [role='button'], [role='slider'], [role='switch'], [role='tab'], [tabindex]";

const isControl = (target: EventTarget | null): boolean => {
  const el = target as HTMLElement | null;
  if (el === null || typeof el.closest !== "function") {
    return false;
  }
  return el.closest(CONTROL_SELECTOR) !== null;
};

const matches = (event: KeyboardEvent, sequence: string): boolean => {
  const parts = sequence.split("+");
  const key = parts.pop() ?? "";
  const needCtrl = parts.includes("Ctrl");
  const needAlt = parts.includes("Alt");
  const needShift = parts.includes("Shift");
  if (needCtrl) {
    if (!event.ctrlKey && !event.metaKey) {
      return false;
    }
  } else if (event.ctrlKey || event.metaKey) {
    /* 未声明 Ctrl 的组合键一律不接管: 否则 mac 上的 Cmd 组合会被当成普通键吞掉 */
    return false;
  }
  if (event.altKey !== needAlt || event.shiftKey !== needShift) {
    return false;
  }
  const code = event.code;
  if (key === "Space") {
    return code === "Space";
  }
  if (key === "ArrowUp" || key === "ArrowDown" || key === "ArrowLeft" || key === "ArrowRight") {
    return event.key === key;
  }
  if (key === ",") {
    return code === "Comma";
  }
  if (key === ".") {
    return code === "Period";
  }
  if (/^[A-Z]$/.test(key)) {
    return code === "Key" + key;
  }
  if (/^\d$/.test(key)) {
    return code === "Digit" + key;
  }
  return event.key.toUpperCase() === key.toUpperCase();
};

const onGlobalKey = (event: KeyboardEvent) => {
  if (isTyping(event.target)) {
    return;
  }
  const actions: { id: string; run: () => void }[] = [
    { id: "playPause", run: () => store.togglePlay() },
    { id: "prevSong", run: () => store.playPrev() },
    { id: "nextSong", run: () => store.playNext(false) },
    { id: "volumeUp", run: () => store.changeVolume(design.volumeStep) },
    { id: "volumeDown", run: () => store.changeVolume(-design.volumeStep) }
  ];
  for (const action of actions) {
    if (!matches(event, store.shortcutKeyOf(action.id))) {
      continue;
    }
    /* 空格落在按钮或滑块等控件上时不接管, 否则键盘用户无法用空格激活控件 */
    if (event.code === "Space" && isControl(event.target)) {
      return;
    }
    event.preventDefault();
    /* 长按产生的重复事件只吞掉默认行为, 不重复触发动作 */
    if (event.repeat) {
      return;
    }
    action.run();
    return;
  }
};

/* 页面失去焦点时收起子面板, 并把输入焦点交还 */
const onBlur = () => {
  window.dispatchEvent(new Event("cm:subs-hide"));
};
const onPointerDown = (event: PointerEvent) => {
  const el = event.target as HTMLElement | null;
  if (el === null) {
    return;
  }
  const tag = el.tagName.toLowerCase();
  if (tag !== "input" && tag !== "textarea" && !el.isContentEditable) {
    const active = document.activeElement as HTMLElement | null;
    if (active !== null) {
      const activeTag = active.tagName.toLowerCase();
      if (activeTag === "input" || activeTag === "textarea") {
        active.blur();
      }
    }
  }
};

onMounted(() => {
  mounted.value = true;
  window.addEventListener("keydown", onGlobalKey);
  window.addEventListener("blur", onBlur);
  document.addEventListener("pointerdown", onPointerDown);
});

onUnmounted(() => {
  window.removeEventListener("keydown", onGlobalKey);
  window.removeEventListener("blur", onBlur);
  document.removeEventListener("pointerdown", onPointerDown);
  unbindPanel();
  stopShell();
});

const page = computed(() => shell.value.page);
const loadingUsing = computed(() => shell.value.loadingUsing);
const loadingValue = computed(() => shell.value.loadingValue);
const toast = computed(() => shell.value.toast);
const spread = computed(() => shell.value.spread && !narrow.value);
const shellStyle = computed(() => {
  const one = shell.value;
  return {
    ...themeVars(one.themeId),
    "--sidebar-w": spread.value ? "var(--sidebar-wide)" : "var(--sidebar-narrow)",
    "--lyrics-font": one.lyricsFont === "" ? "var(--default-ui-font)" : one.lyricsFont,
    /* 侧栏宽度由根节点的 grid 轨道决定, 过渡只能挂根节点, 时长取 --fade-fast 令牌 */
    transition: "grid-template-columns var(--fade-fast, 120ms) ease"
  };
});
</script>

<template>
  <div v-if="!mounted" class="boot" />
  <div v-else :class="styles.app" :style="shellStyle">
    <Sidebar />
    <TopNav />
    <main :class="styles.main">
      <HomePage v-if="page === 'home'" />
      <ListPage v-else-if="page === 'likedlist'" kind="liked" />
      <ListPage v-else-if="page === 'recentlist'" kind="recent" />
      <ResultPage v-else-if="page === 'result'" />
      <SettingsPage v-else-if="page === 'settings'" />
      <ThemePage v-else-if="page === 'theme'" />
      <ProfilePage v-else-if="page === 'profile'" />
      <HomePage v-else />
      <div v-if="panelOpen" :class="styles.panelHost" data-panel-host>
        <PlaylistPanel variant="main" />
      </div>
    </main>

    <!-- 歌词页打开时主播放条不卸载, 只停掉它自己的进度计时, 标题测量与封面请求 -->
    <PlayerBar
      variant="main"
      :list-visible="panelOpen"
      :inactive="lyricsOpen"
      @open-lyrics="
        () => {
          panelOpen = false;
          lyricsOpen = true;
        }
      "
      @toggle-list="panelOpen = !panelOpen"
    />

    <LyricsPage v-if="lyricsOpen" @close="lyricsOpen = false" />

    <div v-if="loadingUsing" :class="styles.loadingBar">
      <div :class="styles.loadingFill" :style="{ width: loadingValue + '%' }" />
    </div>

    <div v-if="toast !== null" :class="styles.toast" role="status" aria-live="polite">{{ toast.text }}</div>
  </div>
</template>
