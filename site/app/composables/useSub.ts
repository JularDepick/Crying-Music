/* 区域外点击收起: 呼起按钮与面板各自参与命中判定, 命中任一即豁免 */
import { onUnmounted, toValue, watch, type MaybeRefOrGetter } from "vue";

/* 命中判定目标: 允许传模板 ref, 计算属性或直接给元素, 便于调用侧按需书写 */
type SubTarget = MaybeRefOrGetter<HTMLElement | null | undefined>;

export function useSubPanel(open: MaybeRefOrGetter<boolean>, close: () => void, refs: SubTarget[]): void {
  let cleanup: (() => void) | null = null;
  /* 轮次号: 展开状态快速翻转时, 只有最后一次的延迟挂载会生效 */
  let token = 0;

  const unbind = () => {
    if (cleanup !== null) {
      cleanup();
      cleanup = null;
    }
  };

  const bind = () => {
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      for (const ref of refs) {
        const el = toValue(ref);
        if (el !== null && el !== undefined && target !== null && el.contains(target)) {
          return;
        }
      }
      close();
    };
    /* 页面失去焦点时统一收起子面板, 对应桌面端窗口失去激活的处理 */
    const onBlur = () => close();
    document.addEventListener("pointerdown", onDown);
    window.addEventListener("cm:subs-hide", onBlur);
    cleanup = () => {
      document.removeEventListener("pointerdown", onDown);
      window.removeEventListener("cm:subs-hide", onBlur);
    };
  };

  watch(
    () => toValue(open),
    (isOpen) => {
      token += 1;
      const mine = token;
      unbind();
      if (!isOpen) {
        return;
      }
      /* 延后一轮挂载监听, 避免触发展开的同一次指针事件立刻把面板收起 */
      window.setTimeout(() => {
        if (mine === token) {
          bind();
        }
      }, 0);
    },
    { immediate: true }
  );

  /* 卸载时先作废待挂载的延时任务, 再撤掉已挂载的监听 */
  onUnmounted(() => {
    token += 1;
    unbind();
  });
}
