"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode
} from "react";
import { Icon } from "./Icon";
import styles from "./ui.module.css";

export function IconButton({
  name,
  size = 20,
  color,
  onClick,
  title,
  disabled,
  style,
  activeColor
}: {
  name: string;
  size?: number;
  color?: string;
  onClick?: () => void;
  title?: string;
  disabled?: boolean;
  style?: CSSProperties;
  activeColor?: string;
}) {
  return (
    <button
      type="button"
      className={styles.iconBtn}
      title={title}
      aria-label={title ?? name}
      disabled={disabled}
      onClick={onClick}
      style={{ width: size, height: size, color: disabled ? undefined : color, ...style }}
    >
      <Icon name={name} size={size} color={activeColor ?? "currentColor"} />
    </button>
  );
}

export function PillButton({
  children,
  onClick,
  active,
  disabled,
  width,
  title,
  warn,
  style
}: {
  children: ReactNode;
  onClick?: () => void;
  active?: boolean;
  disabled?: boolean;
  width?: number;
  title?: string;
  warn?: boolean;
  style?: CSSProperties;
}) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={styles.pill + (active ? " " + styles.active : "") + (warn ? " " + styles.confirm : "")}
      style={{ width, ...style }}
    >
      {children}
    </button>
  );
}

export function TabButton({
  label,
  selected,
  onClick,
  width = 96
}: {
  label: string;
  selected: boolean;
  onClick: () => void;
  width?: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={styles.tab + (selected ? " " + styles.tabSelected : "")}
      style={{ width }}
    >
      {label}
      <span className={styles.tabUnderline} />
    </button>
  );
}

export function Choose<T extends string | number>({
  options,
  value,
  onChange
}: {
  options: { label: string; value: T }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className={styles.choose} role="radiogroup">
      {options.map((one) => {
        const on = String(one.value) === String(value);
        return (
          <button
            key={String(one.value)}
            type="button"
            role="radio"
            aria-checked={on}
            className={styles.chooseItem + (on ? " " + styles.chooseItemOn : "")}
            onClick={() => onChange(one.value)}
          >
            <span className={styles.radio}>{on ? <span className={styles.radioDot} /> : null}</span>
            {one.label}
          </button>
        );
      })}
    </div>
  );
}

export function Select<T extends string>({
  options,
  value,
  onChange,
  width
}: {
  options: { label: string; value: T }[];
  value: T;
  onChange: (value: T) => void;
  width?: number;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const current = options.find((one) => one.value === value);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onDown = (event: MouseEvent) => {
      if (wrapRef.current !== null && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  return (
    <div className={styles.selectWrap} ref={wrapRef} style={{ width }}>
      <button type="button" className={styles.selectBtn} onClick={() => setOpen(!open)}>
        {current?.label ?? "跟随系统"}
        <span className={styles.selectChevron} />
      </button>
      {open ? (
        <div className={styles.selectPanel}>
          {options.map((one) => (
            <button
              key={one.value}
              type="button"
              className={
                styles.selectOption + (one.value === value ? " " + styles.selectOptionChosen : "")
              }
              onClick={() => {
                onChange(one.value);
                setOpen(false);
              }}
            >
              {one.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export function Switch({ checked, onChange }: { checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={styles.switch + (checked ? " " + styles.switchOn : "")}
      onClick={() => onChange(!checked)}
    >
      <span className={styles.knob} />
    </button>
  );
}

/* 二次确认: 首击进入确认态, 确认态内 3 秒再击才执行, 超时或隐藏回退;
 * 双击间隔内的第二次点击是误触, 一并忽略 */
export function ConfirmButton({
  label,
  confirmLabel,
  onConfirm,
  iconName,
  width = 80,
  disabled
}: {
  label: string;
  confirmLabel: string;
  onConfirm: () => void;
  iconName?: string;
  width?: number;
  disabled?: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const lastClick = useRef(0);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current !== null) {
        window.clearTimeout(timer.current);
      }
    };
  }, []);

  const stop = () => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  };

  const click = () => {
    const now = Date.now();
    if (confirming) {
      if (now - lastClick.current < 400) {
        return;
      }
      lastClick.current = now;
      stop();
      setConfirming(false);
      onConfirm();
      return;
    }
    lastClick.current = now;
    setConfirming(true);
    stop();
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setConfirming(false);
    }, 3000);
  };

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={click}
      className={styles.pill + (confirming ? " " + styles.confirm : "")}
      style={confirming ? { width, border: "1px solid var(--warn-red)" } : { width }}
    >
      {iconName ? (
        <Icon
          name={iconName}
          size={15}
          color={confirming ? "var(--warn-red)" : "var(--btn-icon-color)"}
        />
      ) : null}
      {confirming ? confirmLabel : label}
    </button>
  );
}

/* 滑块: 横向用于进度, 竖向用于音量; 指针拖动与键盘都可用 */
export function Slider({
  value,
  max,
  onInput,
  onCommit,
  vertical = false,
  enabled = true,
  ariaLabel
}: {
  value: number;
  max: number;
  onInput: (value: number) => void;
  onCommit?: (value: number) => void;
  vertical?: boolean;
  enabled?: boolean;
  ariaLabel?: string;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const ratio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;

  const valueAt = (event: ReactPointerEvent<HTMLDivElement>): number => {
    const el = trackRef.current;
    if (el === null) {
      return 0;
    }
    const rect = el.getBoundingClientRect();
    const r = vertical ? 1 - (event.clientY - rect.top) / rect.height : (event.clientX - rect.left) / rect.width;
    return Math.round(Math.max(0, Math.min(1, r)) * max);
  };

  const down = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!enabled) {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
    onInput(valueAt(event));
  };

  const move = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging || !enabled) {
      return;
    }
    onInput(valueAt(event));
  };

  const up = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging) {
      return;
    }
    setDragging(false);
    onCommit?.(valueAt(event));
  };

  const key = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!enabled) {
      return;
    }
    let delta = 0;
    if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      delta = Math.max(1, Math.round(max / 100));
    } else if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      delta = -Math.max(1, Math.round(max / 100));
    } else if (event.key === "Home") {
      onInput(0);
      onCommit?.(0);
      event.preventDefault();
      return;
    } else if (event.key === "End") {
      onInput(max);
      onCommit?.(max);
      event.preventDefault();
      return;
    }
    if (delta !== 0) {
      const next = Math.max(0, Math.min(max, Math.round(value + delta)));
      onInput(next);
      onCommit?.(next);
      event.preventDefault();
    }
  };

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={Math.round(value)}
      className={styles.slider + (vertical ? " " + styles.sliderVertical : "")}
      style={enabled ? undefined : { opacity: 0.5 }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onKeyDown={key}
    >
      <div className={styles.sliderTrack}>
        <div
          className={styles.sliderFill}
          style={vertical ? { height: ratio * 100 + "%" } : { width: ratio * 100 + "%" }}
        />
        <div
          className={styles.sliderThumb}
          style={vertical ? { bottom: ratio * 100 + "%", top: "auto" } : { left: ratio * 100 + "%" }}
        />
      </div>
    </div>
  );
}

/* 细滚动条: 与内容共用一个容器, 由内容滚动事件驱动 */
export function ScrollBar({
  targetRef,
  deps
}: {
  targetRef: React.RefObject<HTMLElement | null>;
  deps?: unknown[];
}) {
  const [state, setState] = useState({ top: 0, ratio: 0, show: false });
  useEffect(() => {
    const el = targetRef.current;
    if (el === null) {
      return;
    }
    const update = () => {
      const total = el.scrollHeight;
      const view = el.clientHeight;
      if (total <= view + 1) {
        setState({ top: 0, ratio: 0, show: false });
        return;
      }
      setState({
        top: (el.scrollTop / total) * 100,
        ratio: Math.max(0.06, view / total),
        show: true
      });
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => {
      el.removeEventListener("scroll", update);
      observer.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetRef, ...(deps ?? [])]);

  if (!state.show) {
    return null;
  }
  return (
    <div className={styles.scrollTrack}>
      <div
        className={styles.scrollThumb}
        style={{ top: state.top + "%", height: state.ratio * 100 + "%" }}
      />
    </div>
  );
}