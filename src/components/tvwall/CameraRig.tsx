import { useFrame, useThree } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import type * as THREE from "three";
import { PORTRAIT, WALL, clamp, damp, worldX } from "./setData";

export type RigRefs = {
  /** 横向漫游进度 0 → 1 */
  progress: { current: number };
  /** 鼠标归一化位置 -1 → 1 */
  pointer: { current: { x: number; y: number } };
  /** 悬停在哪台彩色电视上（x / y 为它的世界坐标） */
  focus: { current: { x: number; y: number; amount: number } };
  /** 用户是否已经操作过 */
  interacted: { current: boolean };
};

export function CameraRig({ progress, pointer, focus, interacted }: RigRefs) {
  const camera = useThree((state) => state.camera) as THREE.PerspectiveCamera;
  const size = useThree((state) => state.size);
  const reducedMotion = useMemo(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    [],
  );

  const currentX = useRef(progress.current);
  const look = useRef<{ x: number; y: number }>({
    x: -WALL.spanX + progress.current * WALL.spanX * 2,
    y: WALL.lookY,
  });
  const focusAmount = useRef(0);
  const synced = useRef(false);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const portrait = size.height > size.width;
    const wall = portrait ? PORTRAIT : WALL;
    const camY = wall.camY;
    const lookY = wall.lookY;
    const camZ = wall.camZ;
    const fov = wall.fov;

    focusAmount.current = damp(focusAmount.current, focus.current.amount, 3.4, dt);

    // 没人操作时，镜头自己慢慢往前溜一点，画面不至于死
    if (!interacted.current) {
      progress.current = clamp(progress.current + dt * 0.0055, 0, 0.4);
    }

    currentX.current = damp(currentX.current, progress.current, 4.2, dt);

    const x = -wall.spanX + currentX.current * wall.spanX * 2;
    const time = state.clock.elapsedTime;

    // 首次进入（或转屏后第一次）直接把视点对到镜头上，不然会从旧位置慢慢飘过去
    if (!synced.current) {
      look.current.x = x;
      look.current.y = lookY;
      synced.current = true;
    }

    // 手持呼吸感，幅度很小
    const bob = reducedMotion ? 0 : Math.sin(time * 0.52) * 0.016;
    const sway = reducedMotion ? 0 : Math.sin(time * 0.31 + 1.2) * 0.011;

    const targetX = x + pointer.current.x * (portrait ? 0.14 : 0.26) + sway;
    const targetY = camY + bob + pointer.current.y * 0.06 + focusAmount.current * 0.03;
    const targetZ = camZ - focusAmount.current * 0.42;

    camera.position.set(targetX, targetY, targetZ);

    // 悬停彩色电视时，视点略向它靠，但只靠 18%，镜头仍然在走
    const lookX = x * 0.985 + focusAmount.current * (worldX(focus.current.x, portrait) - x) * 0.18;
    const lookYTarget = lookY + bob * 0.7 + pointer.current.y * (portrait ? 0.18 : 0.26);
    look.current.x = damp(look.current.x, lookX, 3.4, dt);
    look.current.y = damp(look.current.y, lookYTarget, 3.4, dt);
    camera.lookAt(look.current.x, look.current.y, 0.5);

    // 一点镜头侧倾
    if (!reducedMotion) camera.rotateZ(pointer.current.x * 0.005);

    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  });

  return null;
}
