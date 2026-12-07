<script setup lang="ts">
/* 单页应用外壳: 侧栏, 顶栏, 页面, 播放栏, 播放列表面板, 歌词页与全局反馈 */
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { design } from "@/lib/design";
import { themeVars } from "@/lib/theme";
import { useApp } from "@/composables/useApp";
import { useNarrow } from "@/composables/useNarrow";
import styles from "./shell.module.css";

const { state, store } = useApp();
const mounted = ref(false);
const lyricsOpen = ref(false);
const panelOpen = ref(false);
const narrow = useNarrow();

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
  () => state.value.page,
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
  } else if (event.ctrlKey) {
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
    if (matches(event, store.shortcutKeyOf(action.id))) {
      /* 空格落在按钮或滑块等控件上时不接管, 否则键盘用户无法用空格激活控件 */
      if (event.code === "Space" && isControl(event.target)) {
        return;
      }
      event.preventDefault();
      action.run();
      return;
    }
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
});

const page = computed(() => state.value.page);
const spread = computed(() => state.value.ui.sidebarSpread && !narrow.value);
const shellStyle = computed(() => {
  const lyricsFont = state.value.ui.lyricsFont;
  return {
    ...themeVars(state.value.ui.themeId),
    "--sidebar-w": spread.value ? "var(--sidebar-wide)" : "var(--sidebar-narrow)",
    "--lyrics-font": lyricsFont === "" ? "var(--default-ui-font)" : lyricsFont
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
      <HomePage v-else />
      <div v-if="panelOpen" :class="styles.panelHost" data-panel-host>
        <PlaylistPanel variant="main" />
      </div>
    </main>

    <PlayerBar
      variant="main"
      :list-visible="panelOpen"
      @open-lyrics="
        () => {
          panelOpen = false;
          lyricsOpen = true;
        }
      "
      @toggle-list="panelOpen = !panelOpen"
    />

    <LyricsPage v-if="lyricsOpen" @close="lyricsOpen = false" />

    <div v-if="state.loading.using" :class="styles.loadingBar">
      <div :class="styles.loadingFill" :style="{ width: state.loading.value + '%' }" />
    </div>

    <div v-if="state.toast !== null" :class="styles.toast">{{ state.toast.text }}</div>
  </div>
</template>
