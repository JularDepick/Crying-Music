<script setup lang="ts" generic="T extends string">
/* 下拉选择: 按钮开合面板, 点击面板外或选中某项后收起; 未命中值时显示跟随系统;
 * 键盘支持 Esc 收起并回焦, 上下键与 Home/End 在选项间移动, Enter 选中 */
import { computed, nextTick, onUnmounted, ref, watch } from "vue";
import styles from "./ui.module.css";

const props = defineProps<{
  options: { label: string; value: T }[];
  value: T;
  width?: number;
  ariaLabel?: string;
}>();

const emit = defineEmits<{ change: [value: T] }>();

const open = ref(false);
/* 键盘高亮的选项下标, 只在展开期间有意义 */
const activeIndex = ref(-1);
const wrapRef = ref<HTMLDivElement | null>(null);
const panelRef = ref<HTMLDivElement | null>(null);
const current = computed(() => props.options.find((one) => one.value === props.value));
/* 触发按钮的可读名: 外部给的名称加上当前值, 单独读值时也有上下文 */
const triggerLabel = computed(() => {
  const label = props.ariaLabel;
  if (label === undefined) {
    return undefined;
  }
  return label + ": " + (current.value?.label ?? "跟随系统");
});

/* 收起面板: 键盘触发时把焦点还给触发按钮 */
const closePanel = (restore: boolean) => {
  if (!open.value) {
    return;
  }
  open.value = false;
  activeIndex.value = -1;
  if (restore) {
    wrapRef.value?.querySelector<HTMLButtonElement>("button")?.focus();
  }
};

/* 面板展开期间监听全局 mousedown, 点在面板外就收起 */
const onDown = (event: MouseEvent) => {
  if (wrapRef.value !== null && !wrapRef.value.contains(event.target as Node)) {
    closePanel(false);
  }
};

/* 选项按 role=option 渲染, 直接按下标取元素移动焦点 */
const focusActive = () => {
  const panel = panelRef.value;
  if (panel === null) {
    return;
  }
  panel.querySelectorAll<HTMLButtonElement>("[role='option']")[activeIndex.value]?.focus();
};

/* 移动高亮: 上下键循环, Home/End 直达两端 */
const moveActive = (index: number) => {
  const count = props.options.length;
  if (count === 0) {
    return;
  }
  activeIndex.value = ((index % count) + count) % count;
  focusActive();
};

const openPanel = () => {
  if (props.options.length === 0) {
    return;
  }
  open.value = true;
  const chosen = props.options.findIndex((one) => one.value === props.value);
  activeIndex.value = chosen >= 0 ? chosen : 0;
  /* 面板渲染完成后才拿得到选项元素 */
  void nextTick(focusActive);
};

const toggle = () => {
  if (open.value) {
    closePanel(false);
    return;
  }
  openPanel();
};

/* 触发按钮: 上下键展开并进入选项, Esc 收起 */
const onTriggerKey = (event: KeyboardEvent) => {
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    event.stopPropagation();
    if (!open.value) {
      openPanel();
      return;
    }
    moveActive(activeIndex.value + (event.key === "ArrowDown" ? 1 : -1));
    return;
  }
  if (event.key === "Escape" && open.value) {
    event.preventDefault();
    event.stopPropagation();
    closePanel(true);
  }
};

/* 面板内按键: 方向键在选项间移动, Enter 由选项按钮自身的点击语义完成 */
const onPanelKey = (event: KeyboardEvent) => {
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    closePanel(true);
    return;
  }
  let next = activeIndex.value;
  if (event.key === "ArrowDown") {
    next = activeIndex.value + 1;
  } else if (event.key === "ArrowUp") {
    next = activeIndex.value - 1;
  } else if (event.key === "Home") {
    next = 0;
  } else if (event.key === "End") {
    next = props.options.length - 1;
  } else {
    return;
  }
  /* 阻止方向键冒泡到全局快捷键, 否则调选项会同时改音量 */
  event.preventDefault();
  event.stopPropagation();
  moveActive(next);
};

/* 焦点离开整个控件时收起, 避免面板悬空留在页面上 */
const onFocusOut = (event: FocusEvent) => {
  if (!open.value) {
    return;
  }
  const next = event.relatedTarget as Node | null;
  if (wrapRef.value !== null && next !== null && wrapRef.value.contains(next)) {
    return;
  }
  closePanel(false);
};

watch(open, (value) => {
  if (value) {
    document.addEventListener("mousedown", onDown);
    return;
  }
  document.removeEventListener("mousedown", onDown);
});

/* 卸载前必须摘掉全局监听, 否则面板收起后残留 */
onUnmounted(() => {
  document.removeEventListener("mousedown", onDown);
});

const pick = (value: T) => {
  emit("change", value);
  closePanel(true);
};
</script>

<template>
  <div ref="wrapRef" :class="styles.selectWrap" :style="width === undefined ? undefined : { width: width + 'px' }" @focusout="onFocusOut">
    <button
      type="button"
      :class="styles.selectBtn"
      aria-haspopup="listbox"
      :aria-expanded="open"
      :aria-label="triggerLabel"
      @click="toggle"
      @keydown="onTriggerKey"
    >
      {{ current?.label ?? "跟随系统" }}
      <span :class="styles.selectChevron" />
    </button>
    <div
      v-if="open"
      ref="panelRef"
      :class="styles.selectPanel"
      role="listbox"
      :aria-label="ariaLabel"
      @keydown="onPanelKey"
    >
      <button
        v-for="one in options"
        :key="one.value"
        type="button"
        role="option"
        tabindex="-1"
        :aria-selected="one.value === value"
        :class="[styles.selectOption, one.value === value && styles.selectOptionChosen]"
        @click="pick(one.value)"
      >
        {{ one.label }}
      </button>
    </div>
  </div>
</template>
