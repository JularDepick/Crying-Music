<script setup lang="ts">
/* 图标以遮罩方式着色, 颜色跟随 currentColor */
import { computed, type CSSProperties } from "vue";
import { withBasePath } from "@/lib/basePath";

const props = withDefaults(
  defineProps<{
    name: string;
    size?: number;
    color?: string;
    style?: CSSProperties;
  }>(),
  { size: 20 }
);

const url = computed(() => "url(" + withBasePath("/icons/" + props.name + ".svg") + ")");
</script>

<template>
  <span
    aria-hidden="true"
    class="icon"
    :style="{
      width: size + 'px',
      height: size + 'px',
      color: color ?? 'inherit',
      WebkitMaskImage: url,
      maskImage: url,
      ...style
    }"
  />
</template>
