/* 预设主题: 六套配色, 以 CSS 变量注入根元素, 换肤只改变量 */

export interface ThemePreset {
  id: string;
  label: string;
  colors: Record<string, string>;
}

export const colorKeys = [
  "canvasColor",
  "leftSidebarColor",
  "leftSidebarHeaderColor",
  "mainAreaColor",
  "topNavBarColor",
  "textColor",
  "btnIconColor",
  "btnHoverColor",
  "hoverDarkColor",
  "choseDarkColor",
  "choseCyanColor",
  "forbdDarkColor",
  "subGrey"
] as const;

export const presets: ThemePreset[] = [
  {
    id: "lime",
    label: "青柠",
    colors: {
      canvasColor: "#f0f0f0",
      leftSidebarColor: "#f0f0f0",
      leftSidebarHeaderColor: "#f0f0f0",
      mainAreaColor: "#f6f6f6",
      topNavBarColor: "#f6f6f6",
      textColor: "#1a1a1a",
      btnIconColor: "#434343",
      btnHoverColor: "#00eb81",
      hoverDarkColor: "#e8e8e8",
      choseDarkColor: "#d8d8d8",
      choseCyanColor: "#00cc65",
      forbdDarkColor: "#bcbcbc",
      subGrey: "#e0e0e0"
    }
  },
  {
    id: "ocean",
    label: "海蓝",
    colors: {
      canvasColor: "#e9eef5",
      leftSidebarColor: "#e9eef5",
      leftSidebarHeaderColor: "#e9eef5",
      mainAreaColor: "#f4f8fc",
      topNavBarColor: "#f4f8fc",
      textColor: "#1a1a1a",
      btnIconColor: "#3a4a5c",
      btnHoverColor: "#2f9cf4",
      hoverDarkColor: "#dfe7f0",
      choseDarkColor: "#cfdae6",
      choseCyanColor: "#1f8ad9",
      forbdDarkColor: "#b5c1cd",
      subGrey: "#dbe3ec"
    }
  },
  {
    id: "sakura",
    label: "樱粉",
    colors: {
      canvasColor: "#f7edf0",
      leftSidebarColor: "#f7edf0",
      leftSidebarHeaderColor: "#f7edf0",
      mainAreaColor: "#fdf7f8",
      topNavBarColor: "#fdf7f8",
      textColor: "#1a1a1a",
      btnIconColor: "#4a3a3f",
      btnHoverColor: "#ff7fa8",
      hoverDarkColor: "#f1e1e5",
      choseDarkColor: "#e7d1d7",
      choseCyanColor: "#e2568a",
      forbdDarkColor: "#cbb4ba",
      subGrey: "#efdfe3"
    }
  },
  {
    id: "wheat",
    label: "麦田",
    colors: {
      canvasColor: "#f4efe6",
      leftSidebarColor: "#f4efe6",
      leftSidebarHeaderColor: "#f4efe6",
      mainAreaColor: "#fbf7f0",
      topNavBarColor: "#fbf7f0",
      textColor: "#1a1a1a",
      btnIconColor: "#4a4034",
      btnHoverColor: "#e0a33c",
      hoverDarkColor: "#ebe2d4",
      choseDarkColor: "#ddd2bf",
      choseCyanColor: "#c98a2e",
      forbdDarkColor: "#bfb2a0",
      subGrey: "#ece3d5"
    }
  },
  {
    id: "ink",
    label: "墨黑",
    colors: {
      canvasColor: "#1e1e1e",
      leftSidebarColor: "#1e1e1e",
      leftSidebarHeaderColor: "#1e1e1e",
      mainAreaColor: "#252525",
      topNavBarColor: "#252525",
      textColor: "#e6e6e6",
      btnIconColor: "#dcdcdc",
      btnHoverColor: "#00eb81",
      hoverDarkColor: "#333333",
      choseDarkColor: "#3d3d3d",
      choseCyanColor: "#00cc65",
      forbdDarkColor: "#7a7a7a",
      subGrey: "#3a3a3a"
    }
  },
  {
    id: "midnight",
    label: "夜蓝",
    colors: {
      canvasColor: "#161c22",
      leftSidebarColor: "#161c22",
      leftSidebarHeaderColor: "#161c22",
      mainAreaColor: "#1c242c",
      topNavBarColor: "#1c242c",
      textColor: "#dde6ef",
      btnIconColor: "#c6d2dd",
      btnHoverColor: "#2f9cf4",
      hoverDarkColor: "#26313b",
      choseDarkColor: "#31404d",
      choseCyanColor: "#1f8ad9",
      forbdDarkColor: "#6d7d8c",
      subGrey: "#2b3742"
    }
  }
];

export const defaultThemeId = "lime";

export function presetById(id: string): ThemePreset | null {
  return presets.find((one) => one.id === id) ?? null;
}

export function colorsOf(id: string): Record<string, string> {
  const p = presetById(id) ?? presetById(defaultThemeId);
  return p ? { ...presetById(defaultThemeId)!.colors, ...p.colors } : presets[0].colors;
}

/* 配色到 CSS 变量: 键名转短横线变量, 由根元素统一挂载 */
export function themeVars(id: string): Record<string, string> {
  const colors = colorsOf(id);
  const vars: Record<string, string> = {};
  for (const key of colorKeys) {
    vars["--" + key.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase())] = colors[key] ?? "";
  }
  vars["--btn-icon-red"] = "#f45555";
  vars["--btn-hover-red"] = "#e44545";
  vars["--warn-red"] = "#ff4411";
  vars["--vip-red"] = "#fe3610";
  vars["--vip-gold"] = "#ffc400";
  return vars;
}