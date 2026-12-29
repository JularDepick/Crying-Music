<script setup lang="ts">
/* 用户页: 一段式邮箱验证码登录与已登录身份信息, 与桌面端同口径 */
import { computed, onMounted, ref, watch } from "vue";
import { useUser } from "@/composables/useUser";
import { levelIconOf, levelOf, listenStamp } from "@/lib/userSign";
import styles from "./profile.module.css";

const { service: user, state } = useUser();
const email = ref(state.value.account.email);
const code = ref("");

const sendLabel = computed(() => {
  const one = state.value;
  if (one.ui.phase === 1) {
    return "正在发送";
  }
  if (!one.ui.codeSent) {
    return "发送验证码";
  }
  if (one.resendLeftSeconds > 0) {
    return "重发 " + String(one.resendLeftSeconds) + "s";
  }
  return "重新发送";
});

const codeVisible = computed(() => {
  const one = state.value;
  return one.ui.codeSent && one.ui.codeSentTo !== "" && one.ui.codeSentTo === email.value.trim().toLowerCase();
});

const iconName = computed(() => levelIconOf(levelOf(state.value.listen.totalSeconds)));
const clientRows = computed(() => {
  const map = new Map<string, { label: string; totalSeconds: number; daySeconds: number }>();
  for (const one of state.value.ui.clients) {
    map.set(one.client, {
      label: one.client === "quick_app" ? "桌面端" : "网页端",
      totalSeconds: one.totalSeconds,
      daySeconds: one.daySeconds
    });
  }
  for (const client of ["quick_app", "site"]) {
    if (!map.has(client)) {
      map.set(client, { label: client === "quick_app" ? "桌面端" : "网页端", totalSeconds: 0, daySeconds: 0 });
    }
  }
  return ["quick_app", "site"].map((key) => map.get(key)!);
});
const cooldownText = computed(() => {
  const left = Math.ceil((state.value.ui.cooldownUntil - state.value.ui.nowMs) / 1000);
  if (left <= 0) {
    return "";
  }
  const h = Math.floor(left / 3600);
  const m = Math.floor((left % 3600) / 60);
  const s = left % 60;
  return h > 0
    ? "冷却剩余 " + String(h) + " 小时 " + String(m) + " 分"
    : "冷却剩余 " + String(m) + " 分 " + String(s) + " 秒";
});

const submitEmail = () => {
  void user.sendCode(email.value);
};
const submitCode = () => {
  void user.verifyCode(email.value, code.value);
};

watch(codeVisible, (visible) => {
  if (visible) {
    window.requestAnimationFrame(() => {
      const input = document.getElementById("cm-code-input");
      input?.focus();
    });
  }
});

onMounted(() => {
  void user.refresh();
});
</script>

<template>
  <div :class="styles.page">
    <div :class="styles.header">用户</div>

    <div v-if="!state.loggedIn" :class="styles.form">
      <label :class="styles.label" for="cm-email-input">邮箱</label>
      <div :class="styles.row">
        <input
          id="cm-email-input"
          v-model="email"
          :class="styles.input"
          placeholder="QQ 邮箱"
          aria-label="邮箱"
          @keydown.enter.prevent="submitEmail"
        />
        <button
          type="button"
          :class="styles.action"
          :disabled="state.ui.phase !== 0 || state.resendLeftSeconds > 0"
          @click="submitEmail"
        >
          {{ sendLabel }}
        </button>
      </div>

      <div v-if="codeVisible" :class="styles.block">
        <label :class="styles.label" for="cm-code-input">验证码</label>
        <div :class="styles.row">
          <input
            id="cm-code-input"
            v-model="code"
            :class="styles.input"
            maxlength="6"
            inputmode="numeric"
            placeholder="六位数字"
            aria-label="验证码"
            @keydown.enter.prevent="submitCode"
          />
          <button
            type="button"
            :class="[styles.action, styles.primary]"
            :disabled="state.ui.phase !== 0"
            @click="submitCode"
          >
            {{ state.ui.phase === 2 ? "登录中" : "登录" }}
          </button>
        </div>
      </div>

      <div v-if="state.ui.hint !== ''" :class="styles.hint" :style="{ color: state.ui.hintError ? 'var(--warn-red)' : 'var(--chose-cyan-color)' }">
        {{ state.ui.hint }}
      </div>
    </div>

    <div v-else :class="styles.account">
      <div :class="styles.identity">
        <img :class="styles.avatar" :src="user.avatarSource(640)" alt="头像" />
        <div :class="styles.meta">
          <div :class="styles.email">{{ state.account.email }}</div>
          <div :class="styles.levelRow">
            <Icon :name="iconName" :size="28" color="var(--vip-red)" />
            <span :class="styles.levelText">
              Lv.{{ levelOf(state.listen.totalSeconds) }} · 听歌 {{ listenStamp(state.listen.totalSeconds) }}
            </span>
          </div>
        </div>
      </div>
      <div :class="styles.divider" />
      <div :class="styles.clientBlock">
        <div :class="styles.clientTitle">全端听歌明细</div>
        <table :class="styles.clientTable">
          <thead>
            <tr>
              <th>客户端</th>
              <th>累计时长</th>
              <th>当日时长</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in clientRows" :key="row.label">
              <td>{{ row.label }}</td>
              <td>{{ listenStamp(row.totalSeconds) }}</td>
              <td>{{ listenStamp(row.daySeconds) }}</td>
            </tr>
          </tbody>
        </table>
        <div v-if="cooldownText !== ''" :class="styles.cooldown">{{ cooldownText }}</div>
      </div>
      <ConfirmButton label="退出登录" confirm-label="确认退出" :width="100" @confirm="user.logout()" />
    </div>
  </div>
</template>
