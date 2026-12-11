<script setup lang="ts">
/* 主题页: 六套预设, 点选即换肤并记为界面偏好 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from "vue";
import { presets } from "@/lib/theme";
import { rememberScroll, recallScroll } from "@/lib/scrollMemo";
import { useApp } from "@/composables/useApp";
import styles from "./list.module.css";

const { state, store } = useApp();
const scrollRef = ref<HTMLDivElement | null>(null);
const current = computed(() => state.value.ui.themeId);

/* 主题页滚动位置: 离开时记下, 回来时还原 */
const SCROLL_KEY = "theme-page";
onMounted(() => {
  void nextTick(() => {
    const el = scrollRef.value;
    if (el !== null) {
      el.scrollTop = recallScroll(SCROLL_KEY);
    }
  });
});
onBeforeUnmount(() => {
  const el = scrollRef.value;
  if (el !== null) {
    rememberScroll(SCROLL_KEY, el.scrollTop);
  }
});
</script>

<template>
  <div :class="styles.page">
    <div :class="styles.themeHeader">
      <h1 :class="styles.title">主题</h1>
      <p :class="styles.themeDesc">选择一套预设配色, 立即生效并记为界面偏好; 应用启动时按该偏好恢复配色</p>
    </div>
    <div :class="styles.themeGrid">
      <div ref="scrollRef" :class="styles.themeScroll">
        <div :class="styles.themeFlow">
          <button
            v-for="preset in presets"
            :key="preset.id"
            type="button"
            :class="[styles.themeCard, preset.id === current && styles.themeCardCurrent]"
            :style="{ background: preset.colors.mainAreaColor }"
            :title="preset.label"
            @click="store.setTheme(preset.id)"
          >
            <span :class="styles.themeCardHover" />
            <span :class="styles.themeSwatch" :style="{ background: preset.colors.canvasColor }">
              <span :class="styles.themeSwatchRow" :style="{ background: preset.colors.mainAreaColor }" />
              <span :class="styles.themeSwatchRow" :style="{ background: preset.colors.hoverDarkColor }" />
              <span :class="styles.themeSwatchRow" :style="{ background: preset.colors.btnHoverColor, width: '62%' }" />
            </span>
            <span :class="styles.themeInfo">
              <span :class="styles.themeLabel" :style="{ color: preset.colors.btnIconColor }">{{ preset.label }}</span>
              <span
                :class="styles.themeState"
                :style="{ color: preset.id === current ? 'var(--chose-cyan-color)' : preset.colors.btnIconColor }"
              >
                {{ preset.id === current ? "使用中" : "点击切换" }}
              </span>
            </span>
          </button>
        </div>
      </div>
      <ScrollBar :target-ref="scrollRef" :deps="[presets.length]" />
    </div>
  </div>
</template>
