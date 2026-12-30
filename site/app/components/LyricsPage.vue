<script setup lang="ts">
/* 全屏歌词页: 封面, 可锚定的歌词列, 逐字进度, 右键调节菜单, 淡出的播放条与播放列表面板 */
import {
  computed,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  shallowRef,
  watch,
  type ComponentPublicInstance,
  type CSSProperties
} from "vue";
import { design } from "@/lib/design";
import { online } from "@/lib/online";
import { mmss } from "@/lib/format";
import type { Entry } from "@/lib/types";
import { useApp } from "@/composables/useApp";
import { useCover } from "@/composables/useCover";
import { useLyrics } from "@/composables/useLyrics";
import { useNarrow } from "@/composables/useNarrow";
import styles from "./lyrics.module.css";
import ui from "./ui.module.css";

const emit = defineEmits<{ close: [] }>();
const { state, store } = useApp();
const mobile = useNarrow(768);

/* 当前条目: 直接按队列与当前键求值, store.currentEntry 读内部字段不参与依赖收集 */
const entry = computed<Entry | null>(() => {
  const key = state.value.currentKey;
  if (key === "") {
    return null;
  }
  return state.value.queue.find((one) => one.key === key) ?? null;
});
/* 歌词页封面常驻视口: 传观察元素走可视优先级 */
const coverRef = shallowRef<Element | null>(null);
const cover = useCover(entry, coverRef);
const lyrics = useLyrics(entry);
/* 歌词缓存键: 偏移量按它读写, 空串表示该曲没有歌词文件 */
const variant = computed(() => lyrics.value.name);

const pageRef = ref<HTMLDivElement | null>(null);
const viewRef = ref<HTMLDivElement | null>(null);
const barRef = ref<HTMLDivElement | null>(null);
const panelRef = ref<HTMLDivElement | null>(null);
const menuRef = ref<HTMLDivElement | null>(null);
/* 歌词设置入口: 右键菜单的键盘替代入口, 关闭菜单时焦点回到它 */
const settingsBtnRef = ref<HTMLButtonElement | null>(null);
/* 行元素表: 锚定与回到当前行都按行首位置换算, 不需要响应式 */
const lineRefs = new Map<number, HTMLDivElement>();
/* 程序化滚动标记: 自己写入的 scrollTop 不当作手动滚动 */
let programmaticScroll = false;
let hideTimer: number | null = null;
let reanchorTimer: number | null = null;
let pageObserver: ResizeObserver | null = null;

const size = ref({ w: 0, h: 0 });
const menu = ref<{ x: number; y: number } | null>(null);
const userScrolled = ref(false);
const seekVisible = ref(false);
const barVisible = ref(true);
const locked = ref(false);
const panelOpen = ref(false);

const anchor = computed(() => state.value.ui.lyricsAnchor);
const baseColor = computed(() => (state.value.ui.lyricsColor === "" ? "var(--btn-icon-color)" : state.value.ui.lyricsColor));
const fontSize = computed(() => state.value.ui.lyricsFontSize);
/* 封面边长同时决定歌词列高度, 取宽高三成里较小的一个; 移动端显示紧凑封面并重新分配纵向空间 */
const coverSide = computed(() => {
  if (mobile.value) {
    return Math.max(72, Math.min(104, size.value.w * 0.28, size.value.h * 0.16));
  }
  return Math.min(size.value.w * 0.32, size.value.h * 0.6);
});
const mobileCoverTop = 60;
const mobileHeadHeight = 56;
const mobileBarReserve = 132;
const mobileHeadTop = computed(() => mobileCoverTop + coverSide.value + 10);
const mobileLyricsTop = computed(() => mobileHeadTop.value + mobileHeadHeight + 8);
const mobileLyricsHeight = computed(() => Math.max(120, size.value.h - mobileLyricsTop.value - mobileBarReserve));

/* 封面与歌词列都按页面尺寸换算位置, 数值需要显式补 px */
const coverStyle = computed(() => {
  if (mobile.value) {
    return {
      left: Math.max(0, (size.value.w - coverSide.value) / 2) + "px",
      top: mobileCoverTop + "px",
      width: coverSide.value + "px",
      height: coverSide.value + "px"
    };
  }
  return {
    left: size.value.w * 0.171 + "px",
    top: size.value.h * 0.261 + "px",
    width: coverSide.value + "px",
    height: coverSide.value + "px"
  };
});

const headStyle = computed(() => {
  if (mobile.value) {
    return { left: "20px", width: Math.max(0, size.value.w - 40) + "px", top: mobileHeadTop.value + "px" };
  }
  return {
    left: size.value.w * 0.576 + "px",
    width: size.value.w * 0.248 + "px",
    top: Math.max(0, size.value.h * 0.261 - 14 - fontSize.value * 2.6) + "px"
  };
});

const headingFontSize = computed(() => (mobile.value ? Math.min(fontSize.value, 20) : fontSize.value));
const titleStyle = computed(() => ({ fontSize: headingFontSize.value + "px", fontFamily: "var(--lyrics-font)" }));
const singerStyle = computed(() => ({
  fontSize: Math.round(headingFontSize.value * design.lyricsSingerFontScale) + "px",
  fontFamily: "var(--lyrics-font)"
}));

/* 歌词列的上下留白把锚定比例换算成可滚动的首尾空间 */
const lyricsStyle = computed(() => {
  if (mobile.value) {
    const height = mobileLyricsHeight.value;
    return {
      left: "20px",
      width: Math.max(0, size.value.w - 40) + "px",
      top: mobileLyricsTop.value + "px",
      height: height + "px",
      paddingTop: height * anchor.value + "px",
      paddingBottom: height * (1 - anchor.value) + "px"
    };
  }
  const side = coverSide.value;
  return {
    left: size.value.w * 0.576 + "px",
    width: size.value.w * 0.248 + "px",
    top: size.value.h * 0.261 + "px",
    height: side + "px",
    paddingTop: side * anchor.value + "px",
    paddingBottom: side * (1 - anchor.value) + "px"
  };
});

const noLyricsStyle = computed(() => ({ fontSize: fontSize.value + "px", fontFamily: "var(--lyrics-font)" }));
/* 加载态复用占位样式, 只用降低不透明度区分, 不引入动画 */
const loadingStyle = computed<CSSProperties>(() => ({ ...noLyricsStyle.value, opacity: 0.6 }));

const seekStyle = computed(() => {
  if (mobile.value) {
    return { right: "16px", top: mobileLyricsTop.value + mobileLyricsHeight.value * anchor.value - 16 + "px" };
  }
  return {
    left: size.value.w * 0.576 - 76 + "px",
    top: size.value.h * 0.261 + coverSide.value * anchor.value - 16 + "px"
  };
});

const menuStyle = computed(() => ({
  left: (menu.value?.x ?? 0) + "px",
  top: (menu.value?.y ?? 0) + "px"
}));

/* 设置入口贴在关闭按钮下方: 不在右侧与播放列表面板重叠, 也不压封面; 移动端移到右上角 */
const menuBtnStyle = computed<CSSProperties>(() => (mobile.value
  ? { position: "absolute", right: "12px", top: "10px", zIndex: 3 }
  : { position: "absolute", left: "20px", top: "52px", zIndex: 3 }));

const barStyle = computed<CSSProperties>(() => ({
  opacity: barVisible.value ? 1 : 0,
  pointerEvents: barVisible.value ? "auto" : "none",
  transition: "opacity " + design.playerBarFadeMs + "ms ease"
}));

/* 气泡时间: 行时间戳减去偏移量才是真实播放位置, 与跳转同口径, 结果不小于 0 */
const seekTimeText = computed(() => {
  const line = lyrics.value.lines[lyrics.value.index];
  const sec = (line?.t ?? 0) - lyrics.value.offsetMs / 1000;
  return mmss(Math.max(0, sec));
});

/* 行元素登记: 卸载时置空, 与旧实现的 ref 回调一致 */
const setLineRef = (index: number, el: Element | ComponentPublicInstance | null) => {
  if (el === null) {
    lineRefs.delete(index);
  } else {
    lineRefs.set(index, el as HTMLDivElement);
  }
};

/* 锚定: 当前行行首落在视口 anchor 比例处, 首行与末行由留白兜底 */
const anchorToCurrent = () => {
  const view = viewRef.value;
  const line = lineRefs.get(lyrics.value.index);
  if (view === null || line === undefined) {
    return;
  }
  programmaticScroll = true;
  view.scrollTop = Math.max(0, line.offsetTop - view.clientHeight * anchor.value);
};

/* 回到当前行提示: 当前行偏离锚定带超过行高的一成才显示 */
const updateSeek = () => {
  const view = viewRef.value;
  const line = lineRefs.get(lyrics.value.index);
  if (view === null || line === undefined) {
    seekVisible.value = false;
    return;
  }
  const bandTop = view.scrollTop + view.clientHeight * anchor.value;
  const tol = Math.max(1, line.offsetHeight * 0.1);
  seekVisible.value = Math.abs(line.offsetTop - bandTop) > tol;
};

/* 手动滚动后延时回到锚定位置, 期间保留用户的阅读位置 */
const scheduleReanchor = () => {
  if (reanchorTimer !== null) {
    window.clearTimeout(reanchorTimer);
  }
  reanchorTimer = window.setTimeout(() => {
    reanchorTimer = null;
    userScrolled.value = false;
    anchorToCurrent();
    updateSeek();
  }, 3000);
};

const showBar = () => {
  barVisible.value = true;
  if (hideTimer !== null) {
    window.clearTimeout(hideTimer);
    hideTimer = null;
  }
};

/* 播放条淡出: 锁定或面板打开时不计时, 由 watch 重新拉开 */
const scheduleHide = () => {
  if (locked.value || panelOpen.value) {
    return;
  }
  if (hideTimer !== null) {
    window.clearTimeout(hideTimer);
  }
  hideTimer = window.setTimeout(() => {
    hideTimer = null;
    barVisible.value = false;
    panelOpen.value = false;
  }, design.playerBarHideDelayMs);
};

/* 当前行或尺寸变化时回到锚定位置; 用户手动滚动期间不打扰 */
watch(
  [() => lyrics.value.index, () => lyrics.value.lines.length, () => size.value.h, anchor, userScrolled],
  () => {
    if (!userScrolled.value) {
      anchorToCurrent();
    }
  },
  { flush: "post" }
);

watch([() => lyrics.value.index, anchor, () => size.value.h], updateSeek, { flush: "post", immediate: true });

/* 锁定或面板打开时保持播放条可见, 否则重新计时淡出 */
watch(
  [locked, panelOpen],
  () => {
    if (locked.value || panelOpen.value) {
      showBar();
    } else {
      scheduleHide();
    }
  },
  { immediate: true }
);

const requestClose = () => emit("close");
const toggleList = () => {
  panelOpen.value = !panelOpen.value;
};
const closePanel = () => {
  panelOpen.value = false;
};

/* 交互锁定: 播放条内的弹层展开时不让它淡出, 值未变则不触发更新 */
const onInteraction = (next: boolean) => {
  if (locked.value !== next) {
    locked.value = next;
  }
};

/* Escape 逐层退出: 先收菜单, 再收面板, 最后退出歌词页 */
const onKeydown = (event: KeyboardEvent) => {
  if (event.key !== "Escape") {
    return;
  }
  if (menu.value !== null) {
    closeMenu(true);
    return;
  }
  if (panelOpen.value) {
    panelOpen.value = false;
    return;
  }
  requestClose();
};

/* 点击外部: 菜单与面板各自豁免自身区域, 面板还豁免播放条上的开关按钮 */
const onDocumentPointerDown = (event: PointerEvent) => {
  const target = event.target as Node | null;
  if (menu.value !== null && menuRef.value !== null && target !== null && menuRef.value.contains(target)) {
    return;
  }
  /* 设置入口自己处理开合, 这里提前收起会与后续的点击互相抵消 */
  if (settingsBtnRef.value !== null && target !== null && settingsBtnRef.value.contains(target)) {
    return;
  }
  if (panelOpen.value) {
    if (panelRef.value !== null && target !== null && panelRef.value.contains(target)) {
      return;
    }
    if (barRef.value !== null && target !== null && barRef.value.contains(target)) {
      return;
    }
  }
  closeMenu(false);
  if (panelOpen.value) {
    panelOpen.value = false;
  }
};

/* 指针进入页脚热区时显示播放条, 离开后重新计时淡出 */
const onPagePointerMove = (event: PointerEvent) => {
  const el = event.currentTarget as HTMLElement;
  const rect = el.getBoundingClientRect();
  const x = event.clientX - rect.left;
  const y = event.clientY - rect.top;
  const inHot =
    x >= 2 - design.playerBarHotPad &&
    x <= rect.width - 2 + design.playerBarHotPad &&
    y >= rect.height - 98 - design.playerBarHotPad &&
    y <= rect.height - 2 + design.playerBarHotPad;
  if (inHot) {
    showBar();
  } else {
    scheduleHide();
  }
};

const onLyricsScroll = () => {
  if (programmaticScroll) {
    programmaticScroll = false;
    updateSeek();
    return;
  }
  userScrolled.value = true;
  updateSeek();
  scheduleReanchor();
};

/* 打开菜单: 先把焦点移进菜单首个控件, 键盘用户才能顺着 Tab 走完各项 */
const openMenu = (x: number, y: number) => {
  menu.value = { x, y };
  void nextTick(() => {
    menuRef.value?.querySelector<HTMLButtonElement>("button")?.focus();
  });
};

/* 收起菜单: Esc 收起时把焦点还给设置入口, 鼠标收起则不抢焦点 */
const closeMenu = (restore: boolean) => {
  if (menu.value === null) {
    return;
  }
  menu.value = null;
  if (restore) {
    settingsBtnRef.value?.focus();
  }
};

/* 焦点离开菜单就收起, 避免菜单悬空挡在页面上 */
const onMenuFocusOut = (event: FocusEvent) => {
  const next = event.relatedTarget as Node | null;
  if (next !== null && menuRef.value !== null && menuRef.value.contains(next)) {
    return;
  }
  closeMenu(false);
};

const toggleMenu = () => {
  if (menu.value !== null) {
    closeMenu(false);
    return;
  }
  const page = pageRef.value;
  const btn = settingsBtnRef.value;
  if (page === null || btn === null) {
    return;
  }
  /* 菜单从按钮下方展开, 同样夹在页面内 */
  const pageRect = page.getBoundingClientRect();
  const box = btn.getBoundingClientRect();
  panelOpen.value = false;
  openMenu(
    Math.min(box.left - pageRect.left, Math.max(8, pageRect.width - 308)),
    Math.min(box.top - pageRect.top + box.height + 4, Math.max(8, pageRect.height - 300))
  );
};

/* 右键菜单: 位置夹在页面内, 预留菜单自身宽高 */
const onLyricsContextMenu = (event: MouseEvent) => {
  event.preventDefault();
  const el = pageRef.value;
  if (el === null) {
    return;
  }
  const rect = el.getBoundingClientRect();
  openMenu(
    Math.min(event.clientX - rect.left, Math.max(8, rect.width - 308)),
    Math.min(event.clientY - rect.top, Math.max(8, rect.height - 300))
  );
};

/* 回到当前行: 取消手动滚动状态并跳转到该行时间戳 */
const seekToLine = () => {
  const line = lyrics.value.lines[lyrics.value.index];
  if (line === undefined) {
    return;
  }
  userScrolled.value = false;
  anchorToCurrent();
  /* 行时间戳减去偏移量才是真实播放位置, 与桌面 LyricsSubTab 的跳转同口径 */
  if (line.t >= 0) {
    store.seek(Math.max(0, line.t * 1000 - lyrics.value.offsetMs));
  }
};

const setOffset = (delta: number) => {
  if (variant.value === "") {
    return;
  }
  online.setLyricsOffsetMs(variant.value, online.lyricsOffsetMs(variant.value) + delta);
};

const resetOffset = () => {
  if (variant.value === "") {
    return;
  }
  online.setLyricsOffsetMs(variant.value, 0);
};

const setFontSize = (value: number) => store.setLyricsFontSize(value);
const setColor = (color: string) => store.setLyricsColor(color);
const setAnchor = (ratio: number) => store.setLyricsAnchor(ratio);

/* 偏移量文案: 正数带加号, 负数直接带负号 */
const offsetText = computed(() => (lyrics.value.offsetMs > 0 ? "+" : "") + lyrics.value.offsetMs + " ms");
/* 菜单脚注: 标注当前歌词档位, 加载中与无歌词各补一句提示 */
const footText = computed(() => {
  const tier = state.value.ui.lyricsEnhanced ? "增强歌词(elrc)" : "普通歌词(lrc)";
  if (lyrics.value.status === "loading") {
    return tier + " · 歌词加载中";
  }
  if (lyrics.value.status === "empty") {
    return tier + " · 该曲暂无歌词";
  }
  return tier;
});

onMounted(() => {
  /* 页面尺寸由观察器跟踪, 窗口缩放与侧栏展开都会改变可用宽高 */
  const el = pageRef.value;
  if (el !== null) {
    const update = () => {
      size.value = { w: el.clientWidth, h: el.clientHeight };
    };
    update();
    pageObserver = new ResizeObserver(update);
    pageObserver.observe(el);
  }
  /* 键盘与外部点击的监听只在页面存在期间需要 */
  window.addEventListener("keydown", onKeydown);
  document.addEventListener("pointerdown", onDocumentPointerDown);
});

onUnmounted(() => {
  if (hideTimer !== null) {
    window.clearTimeout(hideTimer);
    hideTimer = null;
  }
  if (reanchorTimer !== null) {
    window.clearTimeout(reanchorTimer);
    reanchorTimer = null;
  }
  pageObserver?.disconnect();
  pageObserver = null;
  window.removeEventListener("keydown", onKeydown);
  document.removeEventListener("pointerdown", onDocumentPointerDown);
  lineRefs.clear();
});
</script>

<template>
  <div ref="pageRef" :class="styles.page" @pointermove="onPagePointerMove">
    <button type="button" :class="styles.close" title="退出歌词页" @click="requestClose">
      <Icon name="function/closedown" :size="20" />
    </button>

    <button
      ref="settingsBtnRef"
      type="button"
      :class="ui.pill"
      :style="menuBtnStyle"
      :aria-expanded="menu !== null"
      title="歌词设置"
      @click="toggleMenu"
    >
      歌词设置
    </button>

    <div :class="styles.cover" :style="coverStyle">
      <img ref="coverRef" :src="cover" alt="封面" :class="styles.coverImg" />
    </div>

    <div :class="styles.head" :style="headStyle">
      <div :class="styles.songTitle" :style="titleStyle" :title="entry?.songname ?? ''">{{ entry?.songname ?? "" }}</div>
      <div :class="styles.songSinger" :style="singerStyle">{{ entry?.singer ?? "" }}</div>
    </div>

    <div
      ref="viewRef"
      :class="styles.lyrics"
      :style="lyricsStyle"
      @scroll="onLyricsScroll"
      @contextmenu="onLyricsContextMenu"
    >
      <!-- 加载中与无歌词分开渲染, 避免把在途请求显示成没有歌词;
           状态容器常驻并走 aria-live, 切歌时读到状态变化 -->
      <div role="status" aria-live="polite">
        <div v-if="lyrics.status === 'loading'" :class="styles.noLyrics" :style="loadingStyle">歌词加载中</div>
        <div v-else-if="lyrics.status === 'empty'" :class="styles.noLyrics" :style="noLyricsStyle">暂无歌词</div>
      </div>
      <template v-if="lyrics.status === 'ready'">
        <div
          v-for="(line, index) in lyrics.lines"
          :key="index + ':' + line.t"
          :ref="(el) => setLineRef(index, el)"
          :class="styles.line"
        >
          <SungLine
            :line="line"
            :is-current="index === lyrics.index"
            :word="index === lyrics.index ? lyrics.word : -1"
            :progress="index === lyrics.index ? lyrics.progress : 0"
            :font-size="fontSize"
            font-family="var(--lyrics-font)"
            :base-color="index === lyrics.index ? baseColor : 'var(--forbd-dark-color)'"
            sung-color="var(--chose-cyan-color)"
          />
        </div>
      </template>
    </div>

    <button
      v-if="seekVisible"
      type="button"
      :class="styles.seekAnchor"
      :style="seekStyle"
      title="回到当前行"
      :aria-label="'回到当前行 ' + seekTimeText"
      @click="seekToLine"
    >
      <span :class="styles.seekCircle">
        <Icon name="function/jump2playing" :size="14" color="var(--main-area-color)" />
      </span>
      <span :class="styles.seekTime">{{ seekTimeText }}</span>
    </button>

    <div
      v-if="menu !== null"
      ref="menuRef"
      :class="styles.menu"
      :style="menuStyle"
      role="group"
      aria-label="歌词设置"
      @focusout="onMenuFocusOut"
    >
      <div :class="styles.menuRow">
        <span :class="styles.menuLabel">歌词字号</span>
        <button type="button" :class="styles.stepBtn" @click="setFontSize(fontSize - design.lyricsFontSizeStep)">-</button>
        <span :class="styles.menuValue">{{ fontSize }} px</span>
        <button type="button" :class="styles.stepBtn" @click="setFontSize(fontSize + design.lyricsFontSizeStep)">+</button>
      </div>
      <div :class="styles.menuRow">
        <span :class="styles.menuLabel">歌词颜色</span>
        <div :class="styles.swatchRow">
          <button
            v-for="one in design.lyricsColorOptions"
            :key="one.id === '' ? 'theme' : one.id"
            type="button"
            :title="one.label"
            :aria-label="one.label"
            :class="[styles.swatch, state.ui.lyricsColor === one.id && styles.swatchOn, one.id === '' && styles.swatchTheme]"
            :style="one.id === '' ? undefined : { background: one.id }"
            @click="setColor(one.id)"
          />
        </div>
      </div>
      <div :class="styles.menuRow">
        <span :class="styles.menuLabel">显示位置</span>
        <div :class="styles.optionRow">
          <button
            v-for="ratio in design.lyricsAnchorOptions"
            :key="ratio"
            type="button"
            :class="[styles.optionBtn, Math.abs(state.ui.lyricsAnchor - ratio) < 0.001 && styles.optionOn]"
            @click="setAnchor(ratio)"
          >
            {{ Math.round(ratio * 100) }}%
          </button>
        </div>
      </div>
      <div :class="styles.menuRow">
        <span :class="styles.menuLabel">歌词偏移</span>
        <button type="button" :class="styles.stepBtn" @click="setOffset(-design.lyricsOffsetStepMs)">-</button>
        <span :class="styles.menuValue">{{ offsetText }}</span>
        <button type="button" :class="styles.stepBtn" @click="setOffset(design.lyricsOffsetStepMs)">+</button>
        <button type="button" :class="styles.resetBtn" @click="resetOffset">偏移复位</button>
      </div>
      <div :class="styles.menuFoot">{{ footText }}</div>
      <div :class="styles.menuHint">点击菜单外或按 Esc 收起</div>
    </div>

    <!-- 播放条淡出后仍有键盘入口, 回车或空格把它叫回来 -->
    <button
      v-if="!barVisible"
      type="button"
      :class="[styles.hotStrip, ui.plainBtn]"
      title="显示播放条"
      aria-label="显示播放条"
      @mouseenter="showBar"
      @click="showBar"
    ></button>

    <div ref="barRef" :class="styles.barWrap" :style="barStyle">
      <!-- 父组件按帧重绘, Vue 只在属性变化时更新子组件, 不需要旧实现里的 memo 包装 -->
      <PlayerBar
        variant="lyrics"
        :list-visible="panelOpen"
        :force-hidden="!barVisible"
        @open-lyrics="requestClose"
        @toggle-list="toggleList"
        @interaction-change="onInteraction"
      />
    </div>

    <div v-if="panelOpen" ref="panelRef" :class="styles.panelWrap">
      <PlaylistPanel variant="lyrics" @close="closePanel" />
    </div>
  </div>
</template>
