<script setup lang="ts">
/* 设置: 歌词, 按键绑定, 关于与许可三组; 桌面端的播放策略与下载分组不适用于 web 端 */
import { computed, nextTick, onBeforeUnmount, onMounted, onUnmounted, ref, watch } from "vue";
import { useApp } from "@/composables/useApp";
import { rememberScroll, recallScroll, hasScroll } from "@/lib/scrollMemo";
import { appInfo, authorInfo, design } from "@/lib/design";
import { online } from "@/lib/online";
import type { CacheUsage } from "@/lib/online";
import { fileSize2text } from "@/lib/format";
import styles from "./list.module.css";
import settings from "./settings.module.css";

/* 歌词页字体候选: 空值表示跟随系统 */
const FONT_OPTIONS = [
  { label: "跟随系统", value: "" },
  { label: "System UI", value: "system-ui, -apple-system, Segoe UI, sans-serif" },
  { label: "Microsoft YaHei", value: '"Microsoft YaHei", "PingFang SC", sans-serif' },
  { label: "PingFang SC", value: '"PingFang SC", "Microsoft YaHei", sans-serif' },
  { label: "SimSun", value: '"SimSun", "Songti SC", serif' },
  { label: "KaiTi", value: '"KaiTi", "Kaiti SC", serif' },
  { label: "Arial", value: "Arial, Helvetica, sans-serif" },
  { label: "Georgia", value: "Georgia, serif" }
];

/* 运行时依赖: 迁移到 Nuxt 后随包分发的是这一组 */
const THIRD_PARTY = [
  { name: "Nuxt", license: "MIT", url: "https://github.com/nuxt/nuxt" },
  { name: "Vue", license: "MIT", url: "https://github.com/vuejs/core" },
  { name: "Vue Router", license: "MIT", url: "https://github.com/vuejs/router" }
];

/* 歌词字号档位: 按设计常量的上下限与步长展开 */
const FONT_SIZES = Array.from(
  { length: Math.round((design.lyricsFontSizeMax - design.lyricsFontSizeMin) / design.lyricsFontSizeStep) + 1 },
  (_, i) => design.lyricsFontSizeMin + i * design.lyricsFontSizeStep
);
const fontSizeOptions = FONT_SIZES.map((size) => ({ label: String(size), value: size }));

const { state, store } = useApp();

/* 状态版本号: store 每次变更都会换新的 state 对象, 读一次即建立依赖 */
const bump = () => void state.value;

const tab = computed(() => state.value.settingsTab);
const scrollRef = ref<HTMLDivElement | null>(null);

/* 设置页滚动位置: 按分类各记一份, 切分类或离开设置页再回来时还原 */
const scrollKeyOf = (id: string) => "settings:" + id;
const saveScroll = () => {
  const el = scrollRef.value;
  if (el !== null) {
    rememberScroll(scrollKeyOf(tab.value), el.scrollTop);
  }
};
const restoreScroll = () => {
  const el = scrollRef.value;
  if (el === null) {
    return;
  }
  const key = scrollKeyOf(tab.value);
  el.scrollTop = hasScroll(key) ? recallScroll(key) : 0;
};
/* 正在录制的动作 id 与按下中的组合键预览 */
const capturing = ref("");
const preview = ref("");

const onFontChange = (value: string) => {
  store.setUi({ lyricsFont: value });
};
const onFontSizeChange = (value: number) => {
  store.setLyricsFontSize(value);
};
const onEnhancedChange = (value: boolean) => {
  store.setLyricsEnhanced(value);
};

/* 录制组合键: 录制态下全局捕获按键, 点到别处即取消录制, 不留下收不到键的录制态 */
let unbindKeys: (() => void) | null = null;
/* 浏览器保留组合: 绑上也收不到, 还会被浏览器吃掉, 录制时直接拒绝并提示 */
const RESERVED_SEQUENCES = new Set([
  "Ctrl+T",
  "Ctrl+W",
  "Ctrl+N",
  "Ctrl+L",
  "Ctrl+R",
  "Ctrl+P",
  "Ctrl+S",
  "Ctrl+F",
  "Ctrl+J",
  "Ctrl+H",
  "Ctrl+D",
  "Ctrl+Shift+T",
  "Ctrl+Shift+N",
  "Ctrl+Tab",
  "Ctrl+Shift+Tab",
  "F5",
  "F11",
  "F12",
  "Alt+F4"
]);

const onCaptureKey = (event: KeyboardEvent) => {
  event.preventDefault();
  event.stopPropagation();
  if (event.key === "Escape") {
    capturing.value = "";
    preview.value = "";
    return;
  }
  const parts: string[] = [];
  if (event.ctrlKey || event.metaKey) {
    parts.push("Ctrl");
  }
  if (event.altKey) {
    parts.push("Alt");
  }
  if (event.shiftKey) {
    parts.push("Shift");
  }
  if (["Control", "Alt", "Shift", "Meta"].includes(event.key)) {
    preview.value = parts.length > 0 ? parts.join("+") + "+" : "";
    return;
  }
  let name = "";
  if (event.code === "Space") {
    name = "Space";
  } else if (event.code.startsWith("Key")) {
    name = event.code.slice(3);
  } else if (event.code.startsWith("Digit")) {
    name = event.code.slice(5);
  } else if (/^F\d{1,2}$/.test(event.code)) {
    name = event.code;
  } else if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) {
    name = event.key;
  } else if (event.key.length === 1) {
    name = event.key.toUpperCase();
  }
  if (name === "") {
    preview.value = parts.length > 0 ? parts.join("+") + "+" : "";
    return;
  }
  const sequence = [...parts, name].join("+");
  if (RESERVED_SEQUENCES.has(sequence)) {
    store.showToast("该组合被浏览器保留, 换一个");
    capturing.value = "";
    preview.value = "";
    return;
  }
  if (!store.setShortcutKey(capturing.value, sequence)) {
    store.showToast("该组合已被其它动作占用");
  }
  capturing.value = "";
  preview.value = "";
};
const onCaptureDown = () => {
  capturing.value = "";
  preview.value = "";
};

/* 录制态变化时挂上与摘掉监听: 只挂一次, 避免重复注册 */
watch(capturing, (value) => {
  if (value === "") {
    unbindKeys?.();
    return;
  }
  if (unbindKeys !== null) {
    return;
  }
  window.addEventListener("keydown", onCaptureKey, true);
  document.addEventListener("pointerdown", onCaptureDown);
  unbindKeys = () => {
    window.removeEventListener("keydown", onCaptureKey, true);
    document.removeEventListener("pointerdown", onCaptureDown);
    unbindKeys = null;
  };
});

onUnmounted(() => {
  unbindKeys?.();
});

const startCapture = (id: string) => {
  capturing.value = id;
  preview.value = "";
};
/* 恢复默认: 成功与失败都要有反馈, 失败时状态枢纽已经提示占用 */
const onResetShortcut = (id: string) => {
  if (store.resetShortcutKey(id)) {
    store.showToast("已恢复默认键位");
  }
};
const onResetAllShortcuts = () => {
  store.resetAllShortcuts();
  store.showToast("已全部恢复默认键位");
};
/* "全部恢复"是否可点: 至少要有一条自定义过 */
const hasAnyCustomShortcut = computed(() => {
  bump();
  return store.shortcutAnyCustom();
});
/* 按键行: 录制中显示已按下的组合键, 否则显示当前绑定;
 * 组合键与是否自定义都随状态版本号重算, 否则改键后显示不会刷新 */
const keyRows = computed(() => {
  bump();
  return design.shortcutActions.map((action) => ({
    id: action.id,
    label: action.label,
    text: capturing.value === action.id ? preview.value || "按下组合键" : store.shortcutKeyOf(action.id),
    custom: store.shortcutIsCustom(action.id)
  }));
});

/* 曲库与缓存规模: 随状态版本号重算 */
const rowsCount = computed(() => {
  bump();
  return online.rows.length;
});
const rootCount = computed(() => {
  bump();
  return online.metaGroups.reduce((n, group) => n + group.roots.length, 0);
});
/* 封面缓存档位: 与 Select 的字符串值互转, 当前档位由在线曲库读取 */
const coverTtlOptions = design.coverCacheTtlDayOptions.map((days) => ({ label: String(days) + " 天", value: String(days) }));
const coverTtl = ref(String(online.getCoverTtlDays()));
const onCoverTtlChange = (value: string) => {
  coverTtl.value = String(online.setCoverTtlDays(Number(value)));
};

/* 缓存占用: 条数与字节来自索引, 配额来自浏览器; 清理后重取 */
const cacheUsage = ref<CacheUsage>({ coverCount: 0, coverBytes: 0, lyricsCount: 0, lyricsBytes: 0, quota: null, usage: null });
/* 首次读取完成前不要把 quota 为 null 当成"浏览器不支持", 否则会先闪一句错话 */
const usageReady = ref(false);
const refreshUsage = () => {
  void online.cacheUsage().then((one) => {
    cacheUsage.value = one;
    usageReady.value = true;
  });
};
/* 字节文本: 零值按 0 B 显示, 不用 fileSize2text 的未知占位 */
const sizeText = (bytes: number): string => (bytes > 0 ? fileSize2text(bytes) : "0 B");
const coverUsageText = computed(() => {
  const one = cacheUsage.value;
  return one.coverCount === 0 ? "尚无封面缓存" : "已缓存 " + one.coverCount + " 张 / " + sizeText(one.coverBytes);
});
const lyricsUsageText = computed(() => {
  const one = cacheUsage.value;
  return one.lyricsCount === 0 ? "尚无歌词缓存" : "已缓存 " + one.lyricsCount + " 份 / " + sizeText(one.lyricsBytes);
});
const storageText = computed(() => {
  const one = cacheUsage.value;
  if (!usageReady.value) {
    return "正在读取缓存占用...";
  }
  if (one.usage === null || one.quota === null) {
    return "浏览器未提供存储配额信息, 这里只统计本站的封面与歌词索引.";
  }
  return "浏览器已用 " + sizeText(one.usage) + " / 配额 " + sizeText(one.quota) + ".";
});
const onClearCovers = () => {
  void online.clearCovers().then(refreshUsage);
};
const onClearLyrics = () => {
  void online.clearLyrics().then(refreshUsage);
};

onMounted(() => {
  refreshUsage();
  /* 离开设置页再回来时回到上次所在的滚动位置 */
  void nextTick(restoreScroll);
});
onBeforeUnmount(saveScroll);
/* 切到设置页的任一分类时重取一次, 缓存规模可能已在别的页面变化;
 * 同时先存下上一分类的位置, 再还原这一分类的位置 */
watch(tab, (_next, prev) => {
  rememberScroll(scrollKeyOf(prev), scrollRef.value?.scrollTop ?? 0);
  refreshUsage();
  void nextTick(restoreScroll);
});
</script>

<template>
  <div :class="styles.page">
    <div :class="styles.header">
      <h1 :class="styles.title">设置</h1>
      <div :class="styles.tabs">
        <TabButton label="歌词" :selected="tab === 'lyrics'" @click="store.setSettingsTab('lyrics')" />
        <TabButton label="按键绑定" :selected="tab === 'keys'" @click="store.setSettingsTab('keys')" />
        <TabButton label="关于" :selected="tab === 'about'" @click="store.setSettingsTab('about')" />
      </div>
    </div>

    <div :class="settings.body">
      <div ref="scrollRef" :class="settings.scroller">
        <div v-if="tab === 'lyrics'" :class="settings.section">
          <span :class="settings.label">歌词增强</span>
          <Switch :checked="state.ui.lyricsEnhanced" aria-label="歌词增强" @change="onEnhancedChange" />
          <p :class="settings.note">
            开启后优先取增强歌词, 当前行按词级时间戳逐字着色; 取不到增强歌词时自动退回普通歌词, 只剩行级高亮.
          </p>

          <span :class="settings.label">歌词页字体</span>
          <Select :options="FONT_OPTIONS" :value="state.ui.lyricsFont" aria-label="歌词页字体" @change="onFontChange" />
          <p :class="settings.note">只作用于全屏歌词页, 与界面字体相互独立.</p>

          <span :class="settings.label">歌词字号</span>
          <Choose :value="state.ui.lyricsFontSize" :options="fontSizeOptions" @change="onFontSizeChange" />
          <p :class="settings.note">歌词页内也可以用右键菜单随时调整字号, 当前行颜色与锚定位置.</p>

          <span :class="settings.label">封面缓存</span>
          <Select :options="coverTtlOptions" :value="coverTtl" aria-label="封面缓存时长" @change="onCoverTtlChange" />
          <p :class="settings.note">
            缓存生命周期在封面写入那一刻确定, 改档位只影响之后缓存的封面; 封面过期或坏图可以立即清理后重新下载.
          </p>
          <div :class="settings.cacheRow">
            <ConfirmButton label="立即清理" confirm-label="确认清理" :width="100" @confirm="onClearCovers" />
            <span :class="settings.cacheStat" role="status">{{ coverUsageText }}</span>
          </div>

          <span :class="settings.label">歌词缓存</span>
          <div :class="settings.cacheRow">
            <ConfirmButton label="立即清理" confirm-label="确认清理" :width="100" @confirm="onClearLyrics" />
            <span :class="settings.cacheStat" role="status">{{ lyricsUsageText }}</span>
          </div>
          <p :class="settings.note">
            增强与普通两档歌词各用各的缓存名, 超出 4MB 或 400 份时按最久未用淘汰; 清理只删本地正文, 手动调整的歌词偏移保留.
          </p>
          <p :class="settings.note" role="status">{{ storageText }}</p>
        </div>

        <div v-else-if="tab === 'keys'" :class="settings.section">
          <span :class="settings.label">按键绑定</span>
          <div v-for="row in keyRows" :key="row.id" :class="settings.keyRow">
            <span :class="settings.keyLabel">{{ row.label }}</span>
            <button
              type="button"
              :class="[settings.keyCombo, capturing === row.id || row.custom ? settings.keyComboOn : '']"
              title="点击后按下新的组合键, Esc 取消"
              @click="startCapture(row.id)"
            >
              {{ row.text }}
            </button>
            <PillButton :width="100" :disabled="!row.custom" @click="onResetShortcut(row.id)">
              恢复默认
            </PillButton>
          </div>
          <div :class="settings.keyRow">
            <span :class="settings.keyLabel">全部动作</span>
            <PillButton :width="100" :disabled="!hasAnyCustomShortcut" @click="onResetAllShortcuts">
              全部恢复
            </PillButton>
          </div>
          <p :class="settings.note">
            输入框获得焦点或正在录制按键时, 快捷键不响应; 录制时会拒绝浏览器保留的个别组合.
          </p>
        </div>

        <div v-else-if="tab === 'about'" :class="settings.section">
          <span :class="settings.aboutName">{{ appInfo.name }}</span>
          <span :class="settings.aboutMeta">版本 {{ appInfo.version }}</span>
          <span :class="settings.aboutMeta">
            作者
            <a :class="settings.link" :href="authorInfo.url" target="_blank" rel="noreferrer">{{ authorInfo.name }}</a>
          </span>
          <p :class="settings.aboutDesc">
            泣水音乐的网页版在线播放器: 曲库来自在线清单, 播放, 喜欢, 最近播放, 播放队列与歌词全部在浏览器本地完成,
            可用邮箱验证码登录并累计听歌时长, 未登录时听歌功能一致; 偏好与缓存留在浏览器里.
          </p>

          <span :class="settings.label">本项目</span>
          <p :class="settings.note">
            源码与许可见 <a :class="settings.link" :href="appInfo.repo" target="_blank" rel="noreferrer">GitHub 仓库</a>;
            许可全文与版权声明见仓库中的 <a :class="settings.link" :href="appInfo.repo + '/blob/main/LICENSE'" target="_blank" rel="noreferrer">LICENSE</a>与
            <a :class="settings.link" :href="appInfo.repo + '/blob/main/COPYRIGHT'" target="_blank" rel="noreferrer">COPYRIGHT</a>.
          </p>

          <span :class="settings.label">运行时依赖</span>
          <div :class="settings.depList">
            <div v-for="one in THIRD_PARTY" :key="one.name" :class="settings.depRow">
              <span :class="settings.depName">{{ one.name }}</span>
              <span :class="settings.depLicense">{{ one.license }}</span>
              <a :class="settings.link" :href="one.url" target="_blank" rel="noreferrer">{{ one.url }}</a>
            </div>
          </div>
          <p :class="settings.note">依赖均为 MIT 许可, 全文见各自仓库, 本站不再随包分发许可文本.</p>

          <span :class="settings.label">在线曲库与本地缓存</span>
          <p :class="settings.note">
            当前曲目 {{ rowsCount }} 首, 覆盖 {{ rootCount }} 个数据根;
            缓存命中时直接复用, 封面与歌词的占用与清理在歌词分组里.
          </p>

          <div :class="settings.authorFoot">{{ appInfo.name }} · {{ authorInfo.name }}</div>
        </div>
      </div>
      <ScrollBar :target-ref="scrollRef" :deps="[tab]" />
    </div>
  </div>
</template>
