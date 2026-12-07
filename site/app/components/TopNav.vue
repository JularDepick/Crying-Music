<script setup lang="ts">
/* 顶栏: 后退, 前进, 刷新与搜索; 不做浏览器之外的窗口操控 */
import { ref } from "vue";
import { useApp } from "@/composables/useApp";
import styles from "./shell.module.css";

const { state, store } = useApp();
const keyword = ref("");

const onBack = () => store.back();
const onForward = () => store.forward();
const onRefresh = () => store.refreshPage();
const onSearch = () => store.search(keyword.value);
const onKeywordKeydown = (event: KeyboardEvent) => {
  if (event.key === "Enter") {
    event.preventDefault();
    store.search(keyword.value);
  }
};
</script>

<template>
  <header :class="styles.topNav">
    <div :class="styles.hisButtons">
      <IconButton
        name="topnavbar/backward"
        title="后退"
        :disabled="state.history.length === 0"
        :color="state.history.length === 0 ? 'var(--forbd-dark-color)' : undefined"
        @click="onBack"
      />
      <IconButton
        name="topnavbar/forward"
        title="前进"
        :disabled="state.future.length === 0"
        :color="state.future.length === 0 ? 'var(--forbd-dark-color)' : undefined"
        @click="onForward"
      />
      <IconButton name="topnavbar/refresh" title="刷新当前页" @click="onRefresh" />
    </div>

    <div :class="styles.searchArea">
      <input
        v-model="keyword"
        :class="styles.searchInput"
        placeholder="搜索音乐"
        aria-label="搜索音乐"
        @keydown="onKeywordKeydown"
      />
      <button type="button" :class="styles.searchBtn" title="搜索" @click="onSearch">
        <Icon name="topnavbar/search" :size="20" />
      </button>
    </div>
  </header>
</template>
