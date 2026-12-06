/* 播放内核: 浏览器原生 audio 元素, 对外只暴露加载, 播放, 暂停, 跳转与音量 */

export interface AudioHandlers {
  onTime: (positionMs: number, durationMs: number) => void;
  onPlaying: (playing: boolean) => void;
  onEnded: () => void;
  onError: () => void;
}

let el: HTMLAudioElement | null = null;
let handlers: AudioHandlers | null = null;

export function initAudio(h: AudioHandlers): void {
  handlers = h;
  if (el !== null) {
    return;
  }
  const audio = new Audio();
  audio.preload = "auto";
  el = audio;
  /* 流式播放时 duration 可能是 Infinity, 只在有限时上报, 否则由清单时长兜底 */
  const durationMs = (): number => (Number.isFinite(audio.duration) ? audio.duration * 1000 : 0);
  const report = () => handlers?.onTime(audio.currentTime * 1000, durationMs());
  audio.addEventListener("timeupdate", report);
  audio.addEventListener("durationchange", report);
  audio.addEventListener("loadedmetadata", report);
  audio.addEventListener("playing", () => handlers?.onPlaying(true));
  audio.addEventListener("pause", () => handlers?.onPlaying(false));
  audio.addEventListener("ended", () => handlers?.onEnded());
  audio.addEventListener("error", () => handlers?.onError());
}

export function loadAudio(url: string, startMs: number): void {
  if (el === null) {
    return;
  }
  el.src = url;
  el.load();
  const seek = () => {
    if (startMs > 0 && Number.isFinite(el!.duration)) {
      el!.currentTime = Math.min(startMs / 1000, Math.max(0, el!.duration - 0.2));
    }
    el!.removeEventListener("loadedmetadata", seek);
  };
  el.addEventListener("loadedmetadata", seek);
}

export function playAudio(): void {
  if (el === null) {
    return;
  }
  void el.play().catch(() => undefined);
}

export function pauseAudio(): void {
  el?.pause();
}

export function stopAudio(): void {
  if (el === null) {
    return;
  }
  el.pause();
  el.currentTime = 0;
}

export function seekAudio(ms: number): void {
  if (el !== null && Number.isFinite(el.duration)) {
    el.currentTime = Math.max(0, Math.min(ms / 1000, el.duration));
  }
}

export function setAudioVolume(volume: number): void {
  if (el !== null) {
    el.volume = Math.max(0, Math.min(1, volume / 100));
  }
}

export function audioPositionMs(): number {
  return el === null ? 0 : el.currentTime * 1000;
}

export function audioPlaying(): boolean {
  return el !== null && !el.paused && !el.ended;
}

export function audioHasSource(): boolean {
  return el !== null && (el.currentSrc !== "" || el.getAttribute("src") !== null);
}