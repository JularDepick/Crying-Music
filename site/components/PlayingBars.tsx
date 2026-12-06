"use client";

import styles from "./player.module.css";

/* 播放中的四根跳动柱: 相位偏移与参考 svg 一致 */
export default function PlayingBars({
  active,
  size = 17,
  color
}: {
  active: boolean;
  size?: number;
  color?: string;
}) {
  const delays = [0, 0.8, 0.9, 0.7];
  return (
    <span
      className={styles.playingBars + (active ? "" : " " + styles.playingBarsPaused)}
      style={{ width: size, height: size, color }}
      aria-hidden="true"
    >
      {delays.map((one, index) => (
        <span
          key={index}
          style={{
            animationDelay: (-one * 1.2).toFixed(2) + "s",
            width: Math.max(1.5, size / 9)
          }}
        />
      ))}
    </span>
  );
}