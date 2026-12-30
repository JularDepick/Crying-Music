<script setup lang="ts">
/* 播放条: 主界面与歌词页各一份实例
 * 左侧封面与曲名, 中间播放顺序与播控及进度, 右侧播放列表开关 */
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from "vue";
import { useApp } from "@/composables/useApp";
import { useCover } from "@/composables/useCover";
import { useSubPanel } from "@/composables/useSub";
import { useNarrow } from "@/composables/useNarrow";
import { audioPositionMs } from "@/lib/audio";
import { int2mmss } from "@/lib/format";
import type { PlayMode } from "@/lib/types";
import styles from "./player.module.css";

const props = withDefaults(
  defineProps<{
    variant: "main" | "lyrics";
    listVisible: boolean;
    /* 歌词页播放条淡出时一并收起弹层, 不留可见状态 */
    forceHidden?: boolean;
    /* 停用内部副作用: 主界面播放条在歌词页打开期间不推进度, 不测标题, 不请求封面;
     * 与桌面端 ownsPlayerSideEffects 的职责分工同构, 只停副作用, 不改视觉与交互 */
    inactive?: boolean;
  }>(),
  { inactive: false }
);

/* 停用开关: 变暗与遮挡由歌词页覆盖层负责, 播放条自身只停掉定时器与观察器 */
const inactive = computed(() => props.inactive);

const emit = defineEmits<{
  openLyrics: [];
  toggleList: [];
  interactionChange: [locked: boolean];
}>();

/* 播放顺序四态: 数值与 PlayMode 对应 */
const MODES: { mode: PlayMode; label: string; icon: string }[] = [
  { mode: 0, label: "随机播放", icon: "playerbar/randomsort" },
  { mode: 1, label: "顺序播放", icon: "playerbar/listsort" },
  { mode: 2, label: "单曲循环", icon: "playerbar/cycleone" },
  { mode: 3, label: "列表循环", icon: "playerbar/cyclelist" }
];
const MODE_ICONS = ["playerbar/randomsort", "playerbar/listsort", "playerbar/cycleone", "playerbar/cyclelist"];

const { state, store } = useApp();
const mobile = useNarrow(768);
/* 读一次 state 建立依赖: store.currentEntry() 读的是普通字段, 不进响应式 */
const entry = computed(() => {
  state.value.currentKey;
  return store.currentEntry();
});
/* 播放条常驻视口: 传观察元素走可视优先级, 切页清扫不会撤掉它的排队请求;
 * 停用期间不观察也不入队, 已经缓存的封面照常显示 */
const coverRef = shallowRef<Element | null>(null);
const coverSrc = useCover(entry, coverRef, inactive);
const modeOpen = ref(false);
const volumeOpen = ref(false);
const moreOpen = ref(false);
const dragValue = ref<number | null>(null);
const overflow = ref(0);
const tick = ref(0);
const titleWrapRef = ref<HTMLDivElement | null>(null);
const titleRef = ref<HTMLSpanElement | null>(null);
const modeBtnRef = ref<HTMLElement | null>(null);
const modePanelRef = ref<HTMLElement | null>(null);
const volBtnRef = ref<HTMLElement | null>(null);
const volPanelRef = ref<HTMLElement | null>(null);
const moreBtnRef = ref<HTMLElement | null>(null);
const morePanelRef = ref<HTMLElement | null>(null);

useSubPanel(modeOpen, () => {
  modeOpen.value = false;
}, [modeBtnRef, modePanelRef]);
useSubPanel(volumeOpen, () => {
  volumeOpen.value = false;
}, [volBtnRef, volPanelRef]);
useSubPanel(moreOpen, () => {
  moreOpen.value = false;
}, [moreBtnRef, morePanelRef]);

/* 歌词页淡出播放条时把弹层一并收起, 不留可见状态 */
watch(
  () => props.forceHidden,
  () => {
    if (props.forceHidden === true) {
      modeOpen.value = false;
      volumeOpen.value = false;
      moreOpen.value = false;
      dragValue.value = null;
    }
  }
);

const anyOpen = computed(() => modeOpen.value || volumeOpen.value || moreOpen.value);
watch(anyOpen, (open) => {
  emit("interactionChange", open);
});
onMounted(() => {
  emit("interactionChange", anyOpen.value);
});

const song = computed(() => entry.value?.songname ?? "曲名");
const singer = computed(() => entry.value?.singer ?? "歌手");
const title = computed(() => (entry.value === null ? "曲名 - 歌手" : song.value + " - " + singer.value));
const liked = computed(() => entry.value !== null && state.value.liked.includes(entry.value.key));

/* 曲名超出视口宽度时按溢出量轮播 */
const measure = () => {
  /* 停用期间跳过测量, 恢复时由开关回调补测一次 */
  if (inactive.value) {
    return;
  }
  const wrap = titleWrapRef.value;
  const inner = titleRef.value;
  if (wrap === null || inner === null) {
    overflow.value = 0;
    return;
  }
  overflow.value = Math.max(0, inner.scrollWidth - wrap.clientWidth);
};

/* 轮播位移取决于标题文本与可用视口宽度: 换歌, 展开侧栏与窗口跨断点都会改变溢出量 */
let titleObserver: ResizeObserver | null = null;
const unbindMeasure = () => {
  if (titleObserver !== null) {
    titleObserver.disconnect();
    titleObserver = null;
  }
};
const bindMeasure = () => {
  unbindMeasure();
  if (inactive.value) {
    return;
  }
  const wrap = titleWrapRef.value;
  const inner = titleRef.value;
  if (wrap === null || inner === null) {
    return;
  }
  /* 视口尺寸变化看外层, 标题文本尺寸变化看内层, 两者都要重新测量 */
  titleObserver = new ResizeObserver(() => {
    measure();
  });
  titleObserver.observe(wrap);
  titleObserver.observe(inner);
};

onMounted(() => {
  measure();
  bindMeasure();
});
/* 换歌时标题节点按 key 重建, 动画从头开始, 观察器要重新挂到新节点上 */
watch(
  title,
  () => {
    measure();
    bindMeasure();
  },
  { flush: "post" }
);
onUnmounted(unbindMeasure);

/* 停用开关: 断开标题观察器, 恢复时按当前节点重新挂上并测一次 */
watch(
  inactive,
  (off) => {
    if (off) {
      unbindMeasure();
      return;
    }
    measure();
    bindMeasure();
  },
  { flush: "post" }
);

const titleStyle = computed<Record<string, string> | undefined>(() => {
  if (overflow.value <= 0) {
    return undefined;
  }
  return {
    "--marquee-shift": -overflow.value + "px",
    "--marquee-duration": Math.max(3600, overflow.value * 30 * 4) + "ms"
  };
});

/* 播放中自行按 250 毫秒推进进度条, 不依赖状态枢纽的粗粒度位置 */
let timer: number | null = null;
const stopTick = () => {
  if (timer !== null) {
    window.clearInterval(timer);
    timer = null;
  }
};
const startTick = () => {
  stopTick();
  timer = window.setInterval(() => {
    tick.value += 1;
  }, 250);
};

/* 停用期间不跑进度计时器, 恢复时按当前播放状态重新起 */
const ticking = computed(() => state.value.playing && !inactive.value);
watch(
  ticking,
  (on) => {
    if (on) {
      startTick();
    } else {
      stopTick();
    }
  },
  { immediate: true }
);
onUnmounted(stopTick);

const playing = computed(() => state.value.playing);
const durationSec = computed(() => Math.max(0, Math.floor(state.value.durationMs / 1000)));
const liveMs = computed(() => {
  /* 读 tick 建立响应依赖 */
  const ticked = tick.value;
  void ticked;
  return state.value.playing ? audioPositionMs() : state.value.positionMs;
});
const shownSec = computed(() => (dragValue.value !== null ? dragValue.value : Math.floor(liveMs.value / 1000)));
const progressPercent = computed(() => {
  const total = durationSec.value;
  if (!(total > 0)) {
    return 0;
  }
  return Math.min(100, Math.max(0, (shownSec.value / total) * 100));
});
const modeIcon = computed(() => MODE_ICONS[state.value.playMode] ?? MODE_ICONS[1]);
const gapA = computed(() => (state.value.ui.sidebarSpread ? 30 : 40));

const onLike = () => {
  if (entry.value !== null) {
    store.toggleLiked(entry.value.key);
  }
};

const onMode = (mode: PlayMode) => {
  store.setPlayMode(mode);
  modeOpen.value = false;
};

const onMoreLyrics = () => {
  moreOpen.value = false;
  emit("openLyrics");
};

const onMoreClear = () => {
  moreOpen.value = false;
  store.clearQueue();
};

const onVolumeInput = (value: number) => {
  store.setVolume(value);
};

const onProgressInput = (value: number) => {
  dragValue.value = value;
};

const onProgressCommit = (value: number) => {
  dragValue.value = null;
  /* 拖到末尾: 停在末尾, 不续播也不推进下一首; 其余位置维持"松手即播"的既有行为 */
  if (durationSec.value > 0 && value >= durationSec.value) {
    store.seekToEnd();
    return;
  }
  store.seek(value * 1000);
  if (!state.value.playing) {
    store.togglePlay();
  }
};
</script>

<template>
  <!-- 淡出期间整条不可聚焦: 否则 Tab 会落到已经看不见的按钮上 -->
  <div :class="styles.bar" :data-variant="variant" data-playerbar :inert="forceHidden === true">
    <div :class="styles.left">
      <div :class="styles.coverWrap">
        <img ref="coverRef" :class="styles.coverImg" :src="coverSrc" alt="封面" />
        <button
          type="button"
          :class="styles.coverOverlay"
          :title="variant === 'lyrics' ? '退出歌词页' : '打开歌词页'"
          @click="emit('openLyrics')"
        >
          <Icon
            :name="variant === 'lyrics' ? 'playerbar/lyricsclose' : 'playerbar/lyricsopen'"
            :size="26"
            color="#fff"
          />
        </button>
      </div>
      <div :class="styles.info" @click="mobile && variant === 'main' ? emit('openLyrics') : undefined">
        <div :class="styles.titleRow">
          <div :class="styles.titleViewport" ref="titleWrapRef" :title="overflow > 0 ? title : undefined">
            <span
              :key="title"
              ref="titleRef"
              :class="[styles.titleInner, overflow > 0 && styles.titleScrolling]"
              :style="titleStyle"
            v-text="title"
          />
        </div>
      </div>
      <div v-if="mobile" :class="styles.mobileInfo">
        <div :class="styles.mobileTitle">{{ song }}</div>
        <div :class="styles.mobileSinger">{{ singer }}</div>
      </div>
      <div :class="styles.actions">
          <IconButton
            :name="liked ? 'function/liked' : 'function/like'"
            :size="20"
            :disabled="entry === null"
            :color="
              entry === null
                ? 'var(--forbd-dark-color)'
                : liked
                  ? 'var(--btn-icon-red)'
                  : 'var(--btn-icon-color)'
            "
            title="喜欢"
            @click="onLike"
          />
          <div :class="styles.popWrap" ref="moreBtnRef">
            <IconButton name="function/more" :size="20" title="更多" @click="moreOpen = !moreOpen" />
            <div v-if="moreOpen" :class="styles.morePanel" ref="morePanelRef">
              <button type="button" :class="styles.moreItem" @click="onMoreLyrics">歌词页</button>
              <!-- 清空队列是破坏性操作, 与播放列表面板头部同口径走就地二次确认 -->
              <ConfirmButton
                :class="styles.moreConfirm"
                label="清空列表"
                confirm-label="确认清空"
                :width="104"
                @confirm="onMoreClear"
              />
            </div>
          </div>
        </div>
      </div>
    </div>

    <div :class="styles.center">
      <!-- 按钮间距走内联变量, 窄窗口断点可在样式表里直接覆盖 -->
      <div :class="styles.rowA" :style="{ '--row-gap-a': gapA + 'px' }">
        <div :class="styles.popWrap" ref="modeBtnRef">
          <IconButton :name="modeIcon" :size="20" title="播放顺序" @click="modeOpen = !modeOpen" />
          <div v-if="modeOpen" :class="styles.modePanel" ref="modePanelRef">
            <button
              v-for="one in MODES"
              :key="one.mode"
              type="button"
              :class="styles.modeItem"
              @click="onMode(one.mode)"
            >
              <Icon :name="one.icon" :size="20" />{{ one.label }}
            </button>
          </div>
        </div>
        <IconButton name="playerbar/lastone" :size="20" title="上一曲" @click="store.playPrev()" />
        <button
          type="button"
          :class="styles.playBtn"
          :title="playing ? '暂停' : '播放'"
          @click="store.togglePlay()"
        >
          <Icon :name="playing ? 'playerbar/pause' : 'playerbar/play'" :size="20" />
        </button>
        <IconButton name="playerbar/nextone" :size="20" title="下一曲" @click="store.playNext(false)" />
        <div :class="styles.popWrap" ref="volBtnRef">
          <IconButton
            :name="state.volume === 0 ? 'playerbar/soundless' : 'playerbar/sound'"
            :size="20"
            title="音量"
            @click="volumeOpen = !volumeOpen"
          />
          <div v-if="volumeOpen" :class="styles.volumePanel" ref="volPanelRef">
            <span>{{ state.volume }}%</span>
            <Slider :value="state.volume" :max="100" vertical aria-label="音量" @input="onVolumeInput" />
            <IconButton
              :name="state.volume === 0 ? 'playerbar/soundless.sub' : 'playerbar/sound.sub'"
              :size="20"
              title="静音"
              @click="store.toggleMute()"
            />
          </div>
        </div>
      </div>

      <div :class="styles.rowB">
        <span>{{ int2mmss(shownSec) }}</span>
        <div :class="styles.progressSlider">
          <Slider
            :value="shownSec"
            :max="durationSec"
            aria-label="播放进度"
            @input="onProgressInput"
            @commit="onProgressCommit"
          />
        </div>
        <span>{{ int2mmss(durationSec) }}</span>
      </div>
    </div>

    <div :class="styles.right">
      <IconButton
        name="playerbar/playerlist"
        :size="20"
        title="播放列表"
        :color="listVisible ? 'var(--btn-hover-color)' : undefined"
        @click="emit('toggleList')"
      />
    </div>
    <div :class="styles.miniProgress" aria-hidden="true">
      <div :class="styles.miniProgressFill" :style="{ width: progressPercent + '%' }" />
    </div>
  </div>
</template>
