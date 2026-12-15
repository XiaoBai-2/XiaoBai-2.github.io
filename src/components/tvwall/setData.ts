/**
 * 电视墙的展陈数据。
 *
 * 一墙待机的显像管，一台一月：十八台机器里，十二台按月排开，只有
 * 3 月、7 月、11 月还在放片子，其余全是雪花。
 */

export type ScreenKind = "snow" | "bars" | "poster";

export interface TvSet {
  id: number;
  /** 对应月份（1–12）；纯雪花机为 null，不可点 */
  month: number | null;
  kind: ScreenKind;
  x: number;
  y: number;
  z: number;
  /** 以机身高度 1 为基准的缩放 */
  s: number;
  /** 偏航角，单位度 */
  ry: number;
  /** 侧倾角，单位度 */
  rz: number;
  /** 机身塑料色，与顶点色相乘 */
  body: string;
  /** 屏幕光环颜色 */
  glow: string;
  hero: boolean;
}

export const HEROES = [3, 7, 11] as const;

export const WALL = {
  /** 镜头横向可达的半幅 */
  spanX: 8,
  camY: 3.0,
  lookY: 1.55,
  camZ: 5.4,
  fov: 50,
  sections: 12,
} as const;

/**
 * 竖屏的取景：横向把整面墙压紧到 0.6 倍，镜头跟着往后退——
 * 桌面上一屏能看九米宽的墙，手机上只有三米，不压紧就只剩一台机器泡在黑影里。
 */
export const PORTRAIT = {
  xScale: 0.6,
  spanX: 4.8,
  camY: 2.5,
  /** 视线压得比桌面更低一点：墙在画面上抬，底下留给开场文字 */
  lookY: 1.3,
  camZ: 7.6,
  fov: 50,
} as const;

/** 竖屏时同一台机器在世界里的横坐标 */
export function worldX(x: number, portrait: boolean) {
  return portrait ? x * PORTRAIT.xScale : x;
}

const MONTH_SETS: ReadonlyArray<Omit<TvSet, "id" | "hero"> & { hero?: boolean }> = [
  { month: 1, kind: "snow", x: -10.4, y: 1.05, z: 0.2, s: 0.96, ry: 2, rz: -1.2, body: "#ffffff", glow: "#cfe4ff" },
  { month: 2, kind: "snow", x: -7.8, y: 0.7, z: -0.45, s: 0.7, ry: 5, rz: 1.6, body: "#f4f2ec", glow: "#cfe4ff" },
  { month: 3, kind: "poster", x: -7.8, y: 2.3, z: 0.5, s: 1.14, ry: -6, rz: -0.8, body: "#e9e6df", glow: "#ffc07a", hero: true },
  { month: 4, kind: "snow", x: -5.2, y: 1.35, z: 0.85, s: 0.82, ry: -9, rz: 1.2, body: "#ffffff", glow: "#cfe4ff" },
  { month: 5, kind: "bars", x: -2.6, y: 0.72, z: -0.12, s: 0.66, ry: 6, rz: -1.8, body: "#f7f5ef", glow: "#9fd6ff" },
  { month: 6, kind: "snow", x: -2.6, y: 1.9, z: 0.12, s: 0.9, ry: -4, rz: 1, body: "#e6e2db", glow: "#cfe4ff" },
  { month: 7, kind: "poster", x: 0, y: 1.5, z: 0.92, s: 1.26, ry: 0, rz: 0, body: "#ffffff", glow: "#ffd9a8", hero: true },
  { month: 8, kind: "snow", x: 2.6, y: 0.72, z: 0.3, s: 0.72, ry: 8, rz: -1.4, body: "#f2efe8", glow: "#cfe4ff" },
  { month: 9, kind: "snow", x: 2.6, y: 2.1, z: -0.34, s: 0.84, ry: -7, rz: 1.2, body: "#ffffff", glow: "#cfe4ff" },
  { month: 10, kind: "bars", x: 5.2, y: 0.56, z: 0.02, s: 0.64, ry: 4, rz: 1.6, body: "#eeeae2", glow: "#9fd6ff" },
  { month: 11, kind: "poster", x: 5.2, y: 1.7, z: 0.52, s: 1.08, ry: -5, rz: -1, body: "#fbf9f4", glow: "#ffb066", hero: true },
  { month: 12, kind: "snow", x: 7.8, y: 1.02, z: 0.14, s: 0.78, ry: -12, rz: 0.8, body: "#eae6de", glow: "#cfe4ff" },
];

const FILLER_SETS: ReadonlyArray<Omit<TvSet, "id" | "hero" | "month">> = [
  { kind: "snow", x: -10.4, y: 2.95, z: -0.52, s: 0.56, ry: -8, rz: 1, body: "#e3dfd8", glow: "#cfe4ff" },
  { kind: "snow", x: -5.2, y: 3.25, z: -0.3, s: 0.58, ry: 7, rz: -1.2, body: "#d8d4cc", glow: "#cfe4ff" },
  { kind: "snow", x: 0, y: 0.5, z: -0.44, s: 0.62, ry: -6, rz: 1.4, body: "#f8f6f0", glow: "#cfe4ff" },
  { kind: "snow", x: 2.6, y: 3.3, z: -0.1, s: 0.5, ry: 9, rz: -1, body: "#d2cec6", glow: "#cfe4ff" },
  { kind: "snow", x: 7.8, y: 2.75, z: -0.36, s: 0.72, ry: -10, rz: 1.2, body: "#efebe3", glow: "#cfe4ff" },
  { kind: "snow", x: 10.4, y: 1.55, z: 0.32, s: 0.92, ry: -15, rz: -1.4, body: "#8a857d", glow: "#cfe4ff" },
];

export const SETS: TvSet[] = [
  ...MONTH_SETS.map((set, index) => ({
    ...set,
    id: index,
    hero: Boolean((set as { hero?: boolean }).hero),
  })),
  ...FILLER_SETS.map((set, index) => ({
    ...set,
    id: MONTH_SETS.length + index,
    month: null,
    hero: false,
  })),
];

const BY_MONTH = new Map<number, TvSet>(
  SETS.filter((set) => set.month !== null).map((set) => [set.month as number, set]),
);

export function setForMonth(month: number) {
  return BY_MONTH.get(month) ?? null;
}

export function heroSets() {
  return SETS.filter((set) => set.hero);
}

export function posterUrl(month: number) {
  return `/videos/posters/${String(month).padStart(2, "0")}.jpg`;
}

/* ---------- 数学小工具（镜头、页面共用） ---------- */

export function clamp(value: number, min = 0, max = 1) {
  return Math.min(max, Math.max(min, value));
}

export function damp(current: number, target: number, lambda: number, dt: number) {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}
