<script setup lang="ts" generic="T extends string">
/* 下拉选择: 按钮开合面板, 点击面板外或选中某项后收起; 未命中值时显示跟随系统 */
import { computed, onUnmounted, ref, watch } from "vue";
import styles from "./ui.module.css";

const props = defineProps<{
  options: { label: string; value: T }[];
  value: T;
  width?: number;
}>();

const emit = defineEmits<{ change: [value: T] }>();

const open = ref(false);
const wrapRef = ref<HTMLDivElement | null>(null);
const current = computed(() => props.options.find((one) => one.value === props.value));

/* 面板展开期间监听全局 mousedown, 点在面板外就收起 */
const onDown = (event: MouseEvent) => {
  if (wrapRef.value !== null && !wrapRef.value.contains(event.target as Node)) {
    open.value = false;
  }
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
  open.value = false;
};
</script>

<template>
  <div ref="wrapRef" :class="styles.selectWrap" :style="{ width }">
    <button type="button" :class="styles.selectBtn" @click="open = !open">
      {{ current?.label ?? "跟随系统" }}
      <span :class="styles.selectChevron" />
    </button>
    <div v-if="open" :class="styles.selectPanel">
      <button
        v-for="one in options"
        :key="one.value"
        type="button"
        :class="[styles.selectOption, one.value === value && styles.selectOptionChosen]"
        @click="pick(one.value)"
      >
        {{ one.label }}
      </button>
    </div>
  </div>
</template>
