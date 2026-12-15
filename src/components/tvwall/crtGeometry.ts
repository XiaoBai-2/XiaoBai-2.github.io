import * as THREE from "three";
import { RoundedBoxGeometry } from "three-stdlib";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * 一台老显像管的机身几何：一次建好、所有实例共用，合并成单个 BufferGeometry，
 * 顶点色负责塑料 / 面板 / 内凹 / 旋钮的不同材质感，实例色再统一做冷暖区分。
 */

export const BODY_W = 1.24;
export const BODY_H = 1;
export const BODY_D = 0.62;

export const HOLE_W = 0.8;
export const HOLE_H = 0.58;
export const HOLE_Y = 0.045;

const C = {
  shell: "#9c948a",
  bezel: "#d5cec1",
  inset: "#0a0a0b",
  vent: "#211f1b",
  control: "#4b4741",
  knob: "#b3aa9c",
  silver: "#c4bcae",
  feet: "#141312",
} as const;

/** 给合并前的零件上顶点色；索引几何先摊平，保证能 merge */
function paint(geometry: THREE.BufferGeometry, hex: string) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  const count = g.getAttribute("position").count;
  const color = new THREE.Color(hex);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    colors[i * 3] = color.r;
    colors[i * 3 + 1] = color.g;
    colors[i * 3 + 2] = color.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return g;
}

/** 圆角矩形轮廓；cx / cy 为中心 */
function roundedRectPath(cx: number, cy: number, w: number, h: number, r: number) {
  const path = new THREE.Path();
  const x = cx - w / 2;
  const y = cy - h / 2;
  path.moveTo(x + r, y);
  path.lineTo(x + w - r, y);
  path.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  path.lineTo(x + w, y + h - r);
  path.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  path.lineTo(x + r, y + h);
  path.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  path.lineTo(x, y + r);
  path.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return path;
}

function roundedRectShape(cx: number, cy: number, w: number, h: number, r: number) {
  const shape = new THREE.Shape();
  const path = roundedRectPath(cx, cy, w, h, r);
  shape.curves = path.curves;
  shape.currentPoint.copy(path.currentPoint);
  return shape;
}

/** 面板：外圈圆角塑料，中间挖一个圆角方孔（屏幕） */
function buildBezel() {
  const outer = roundedRectShape(0, 0, BODY_W - 0.06, BODY_H - 0.06, 0.075);
  outer.holes.push(roundedRectPath(0, HOLE_Y, HOLE_W, HOLE_H, 0.09) as unknown as THREE.Path);

  const geometry = new THREE.ExtrudeGeometry(outer, {
    depth: 0.072,
    curveSegments: 8,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 2,
  });
  geometry.translate(0, 0, 0.0);
  return geometry;
}

let bodyGeometry: THREE.BufferGeometry | null = null;
let screenGeometry: THREE.BufferGeometry | null = null;

/** 机身：缓坡壳 + 面板 + 内凹 + 顶部散热槽 + 下沿旋钮 + 脚垫 */
export function getBodyGeometry() {
  if (bodyGeometry) return bodyGeometry;

  const parts: THREE.BufferGeometry[] = [];

  // 壳：前后略收，像真的模压塑料壳
  const shell = new RoundedBoxGeometry(BODY_W - 0.02, BODY_H - 0.02, BODY_D, 3, 0.07);
  shell.translate(0, 0, -BODY_D / 2);
  parts.push(paint(shell, C.shell));

  // 背板与顶部散热槽
  const back = new THREE.BoxGeometry(BODY_W - 0.28, BODY_H - 0.26, 0.06);
  back.translate(0, -0.02, -BODY_D - 0.01);
  parts.push(paint(back, C.vent));

  for (let i = 0; i < 4; i += 1) {
    const vent = new THREE.BoxGeometry(0.66, 0.012, 0.034);
    vent.translate(0, BODY_H / 2 - 0.014, -0.2 - i * 0.062);
    parts.push(paint(vent, C.vent));
  }

  // 面板
  parts.push(paint(buildBezel(), C.bezel));

  // 面板后面那块黑：屏幕边缘不露底
  const inset = new THREE.BoxGeometry(HOLE_W + 0.06, HOLE_H + 0.06, 0.03);
  inset.translate(0, HOLE_Y, 0.004);
  parts.push(paint(inset, C.inset));

  // 下沿的细银条、栅格、两颗旋钮
  const strip = new THREE.BoxGeometry(0.42, 0.014, 0.012);
  strip.translate(-0.15, -0.415, 0.086);
  parts.push(paint(strip, C.silver));

  for (let i = 0; i < 6; i += 1) {
    const bar = new THREE.BoxGeometry(0.013, 0.082, 0.012);
    bar.translate(-0.335 + i * 0.031, -0.365, 0.086);
    parts.push(paint(bar, C.control));
  }

  for (let i = 0; i < 2; i += 1) {
    const knob = new THREE.CylinderGeometry(0.03, 0.032, 0.02, 18, 1);
    knob.rotateX(Math.PI / 2);
    knob.translate(0.3 + i * 0.095, -0.365, 0.092);
    parts.push(paint(knob, C.knob));
  }

  // 脚垫
  for (let i = 0; i < 2; i += 1) {
    const foot = new THREE.BoxGeometry(0.18, 0.045, 0.36);
    foot.translate(i === 0 ? -0.36 : 0.36, -BODY_H / 2 - 0.015, -0.24);
    parts.push(paint(foot, C.feet));
  }

  const merged = mergeGeometries(parts, false);
  if (!merged) throw new Error("显像管机身几何合并失败");
  merged.computeBoundingSphere();
  parts.forEach((part) => part.dispose());
  bodyGeometry = merged;
  return bodyGeometry;
}

/** 屏幕：微微鼓起来的玻璃，越靠边越贴住面板 */
export function getScreenGeometry() {
  if (screenGeometry) return screenGeometry;

  const geometry = new THREE.PlaneGeometry(HOLE_W, HOLE_H, 24, 18);
  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  const halfW = HOLE_W / 2;
  const halfH = HOLE_H / 2;

  for (let i = 0; i < position.count; i += 1) {
    const nx = position.getX(i) / halfW;
    const ny = position.getY(i) / halfH;
    const bulge = 0.026 * (1 - nx * nx) * (1 - ny * ny);
    position.setZ(i, bulge);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();

  screenGeometry = geometry;
  return screenGeometry;
}