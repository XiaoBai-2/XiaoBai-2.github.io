import { MeshReflectorMaterial } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { CameraRig, type RigRefs } from "./CameraRig";
import { CrtWall } from "./CrtWall";
import { HOLE_Y } from "./crtGeometry";
import { heroSets, setForMonth, worldX } from "./setData";
import { getGlowTexture } from "./textures";

function ReflectiveFloor() {
  const size = useThree((state) => state.size);
  // 手机低一档，桌面用 1024：模糊反射吃分辨率
  const resolution = size.width > 900 ? 512 : 384;

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -0.4]}>
      <planeGeometry args={[240, 240]} />
      <MeshReflectorMaterial
        resolution={resolution}
        mirror={0.9}
        mixBlur={0.82}
        mixStrength={16}
        blur={[120, 36]}
        roughness={0.8}
        metalness={0.55}
        depthScale={1.2}
        minDepthThreshold={0.3}
        maxDepthThreshold={1.4}
        color="#0b0b10"
        envMapIntensity={0}
      />
    </mesh>
  );
}

/** 地面上的一滩冷光：不是灯，只是一层薄光晕，让地板不至于死黑 */
function FloorGlow() {
  const glow = getGlowTexture();
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, -0.8]}>
      <planeGeometry args={[28, 13]} />
      <meshBasicMaterial
        map={glow}
        color="#1d2a44"
        transparent
        opacity={0.32}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  );
}

/** 远处的星尘：黑房间里的浮尘与星点，给虚空一点深度 */
function StarDust() {
  const positions = useMemo(() => {
    const count = 760;
    const array = new Float32Array(count * 3);
    let seed = 11;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < count; i += 1) {
      array[i * 3] = random() * 96 - 48;
      array[i * 3 + 1] = random() * 34 - 3;
      array[i * 3 + 2] = -6 - random() * 42;
    }
    return array;
  }, []);

  const sprite = getGlowTexture();

  return (
    <points frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        size={0.5}
        sizeAttenuation
        map={sprite}
        color="#cfd9ea"
        transparent
        opacity={0.8}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
        toneMapped={false}
      />
    </points>
  );
}

function Lighting() {
  return (
    <group>
      <ambientLight intensity={0.5} color="#2d3546" />
      <hemisphereLight intensity={0.3} color="#47566f" groundColor="#0c0a0a" />
      {/* 顶前主光：把机身塑料的圆角和面板打出来 */}
      <directionalLight position={[-3, 10, 8]} intensity={0.9} color="#dfe6f2" />
      <directionalLight position={[0, 7, -11]} intensity={0.55} color="#7d9cff" />
      <directionalLight position={[6, 2, 6]} intensity={0.28} color="#ff9a5c" />

      {/* 左边冷蓝，右边暖橙，中间一点暗红，像老式录像厅 */}
      <pointLight position={[-11, 2.4, 3.6]} color="#6a86ff" intensity={24} distance={22} decay={2} />
      <pointLight position={[9.6, 1.4, 3.4]} color="#ffc79a" intensity={14} distance={18} decay={2} />
      <pointLight position={[-12, 1.2, -4]} color="#b3372a" intensity={12} distance={20} decay={2} />
    </group>
  );
}

/** 只在开发环境暴露：把彩色电视的位置投到屏幕坐标，给自动化截图脚本点它 */
function DebugProjector() {
  const camera = useThree((state) => state.camera);
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);

  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const win = window as unknown as Record<string, unknown>;
    const api = (month: number) => {
      const set = setForMonth(month);
      if (!set) return null;
      const portrait = window.innerHeight > window.innerWidth;
      const point = new THREE.Vector3(
        worldX(set.x, portrait),
        set.y + HOLE_Y * set.s,
        set.z + 0.34,
      );
      point.project(camera);
      return {
        x: (point.x * 0.5 + 0.5) * window.innerWidth,
        y: (-point.y * 0.5 + 0.5) * window.innerHeight,
      };
    };
    win.__tvwallProject = api;
    win.__tvwallCam = () => ({
      position: camera.position.toArray(),
      fov: (camera as THREE.PerspectiveCamera).fov,
    });
    win.__tvwallScene = () => ({
      frames: gl.info.render.frame,
      calls: gl.info.render.calls,
      triangles: gl.info.render.triangles,
      children: scene.children.length,
      heroes: heroSets().map((set) => set.month),
    });
    return () => {
      delete win.__tvwallProject;
      delete win.__tvwallCam;
      delete win.__tvwallScene;
    };
  }, [camera, gl, scene]);

  return null;
}

type TvWallSceneProps = {
  rig: RigRefs;
  onHover: (month: number | null) => void;
  onSelect: (month: number) => void;
};

export function TvWallScene({ rig, onHover, onSelect }: TvWallSceneProps) {
  return (
    <>
      <fog attach="fog" args={["#030304", 12, 48]} />
      <Lighting />
      <CrtWall onHover={onHover} onSelect={onSelect} />
      <ReflectiveFloor />
      <FloorGlow />
      <StarDust />
      <CameraRig {...rig} />
      <DebugProjector />
    </>
  );
}
