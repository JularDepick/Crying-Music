/* 用户系统状态桥: 全局唯一 UserService 实例 + 版本号驱动 Vue 响应式 */
import { computed, ref } from "vue";
import { UserService } from "@/lib/user";

let service: UserService | null = null;
const version = ref(0);

export function userService(): UserService {
  if (service === null) {
    service = new UserService();
    service.subscribe(() => {
      version.value += 1;
    });
  }
  return service;
}

export function useUser() {
  const instance = userService();
  const state = computed(() => {
    version.value;
    return instance.state;
  });
  return { service: instance, state };
}
