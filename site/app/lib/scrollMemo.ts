/* 滚动位置记忆: 只存在内存里, 不落盘;
 * 按页面或列表分别记一份, 组件卸载前写入, 重新挂载或切回时读回,
 * 因此关闭再打开面板, 切页再切回, 都停在离开时的位置 */

const positions = new Map<string, number>();

/* 记录某个键当前的滚动位置 */
export function rememberScroll(key: string, top: number): void {
  if (!Number.isFinite(top)) {
    return;
  }
  positions.set(key, Math.max(0, Math.round(top)));
}

/* 读回某个键的滚动位置, 没记过时返回 0 */
export function recallScroll(key: string): number {
  return positions.get(key) ?? 0;
}

/* 是否记过这个键: 区分"记过且为 0"和"从没记过", 后者才走默认定位 */
export function hasScroll(key: string): boolean {
  return positions.has(key);
}

/* 忘掉某个键: 用于内容整体换掉的场景 */
export function forgetScroll(key: string): void {
  positions.delete(key);
}
