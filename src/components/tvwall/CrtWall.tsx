import { useTexture, useVideoTexture } from "@react-three/drei";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { monthFilmSrc } from "@/data/album";
import { HOLE_Y, getBodyGeometry, getScreenGeometry } from "./crtGeometry";
import { SETS, setForMonth, worldX, type TvSet } from "./setData";
import { getGlowTexture } from "./textures";

/**
 * 单位：
 *  1. 机身几何只有一份（顶点色区分壳 / 面板 / 内凹 / 旋钮），用 InstancedMesh 画
 *     十八台机器，只有一次 draw call；
 *  2. 屏幕各自一块微微鼓起的玻璃，跑同一个 CRT 着色器：雪花、测试卡、海报三种信号，
 *     因为屏幕要亮过灯、亮过环境，所以把 fog 和 tone mapping 都关掉，让它可以烧到 1。
 */

const NO_RAYCAST = () => {};

const HERO_POSTERS = [
  "/videos/posters/03.jpg",
  "/videos/posters/07.jpg",
  "/videos/posters/11.jpg",
];

const CRT_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CRT_FRAG = /* glsl */ `
  precision highp float;

  varying vec2 vUv;
  uniform sampler2D uMap;
  uniform float uMode;
  uniform float uTime;
  uniform float uBright;
  uniform vec3 uTint;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  void main() {
    // 弧面玻壳：中间的像素往外推一点，边角收进去
    vec2 p = vUv * 2.0 - 1.0;
    vec2 warped = p * (1.0 + 0.05 * dot(p, p));
    vec2 uv = warped * 0.5 + 0.5;

    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
      gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
      return;
    }

    vec3 col = vec3(0.0);

    if (uMode < 0.5) {
      // 雪花：亮底、粗颗粒，偶尔一道横向撕裂
      vec2 grid = floor(uv * vec2(260.0, 190.0));
      float n = hash21(grid + floor(uTime * 26.0));
      float m = hash21(grid * 0.5 + floor(uTime * 9.0) + 17.0);
      col = mix(vec3(0.26, 0.32, 0.31), vec3(1.0), smoothstep(0.05, 0.9, n * 0.78 + m * 0.32));
      float roll = 0.5 + 0.5 * sin((uv.y + uTime * 0.07) * 6.2831);
      col *= 0.84 + roll * 0.22;
      float tear = step(0.986, hash21(vec2(floor(uTime * 1.6), 3.0)));
      float ty = fract(uTime * 0.41);
      col = mix(col, vec3(0.95), tear * smoothstep(0.03, 0.0, abs(uv.y - ty)) * 0.55);
    } else if (uMode < 1.5) {
      // 海报：压一层很淡的行频，像透过显像管在看
      vec2 puv = vec2(uv.x, mix(0.055, 0.945, uv.y));
      col = texture2D(uMap, puv).rgb;
      // 软肩：照片最亮的日轮不至于直接烧成一团白
      col = col / (1.0 + col * 0.4);
      col *= 0.985 + 0.015 * sin(uv.y * 720.0 + uTime * 2.4);
    } else if (uMode < 2.5) {
      // 七色测试卡 + 灰阶
      float band = floor(clamp(uv.x, 0.0, 0.999) * 7.0);
      vec3 bar = band < 0.5 ? vec3(0.92)
        : band < 1.5 ? vec3(0.94, 0.82, 0.08)
        : band < 2.5 ? vec3(0.08, 0.78, 0.9)
        : band < 3.5 ? vec3(0.08, 0.75, 0.2)
        : band < 4.5 ? vec3(0.75, 0.1, 0.78)
        : band < 5.5 ? vec3(0.9, 0.08, 0.08)
        : vec3(0.08, 0.18, 0.85);
      if (uv.y < 0.28) {
        float step0 = floor(clamp(uv.y / 0.28, 0.0, 0.999) * 6.0);
        col = vec3(mix(0.04, 0.86, step0 / 6.0));
      } else if (uv.y < 0.34) {
        col = vec3(0.02);
      } else {
        col = bar;
      }
    } else {
      // 真的在放片子：切掉片源自带的上下黑边，压一点软肩
      vec2 vuv = vec2(uv.x, mix(0.06, 0.94, uv.y));
      col = texture2D(uMap, vuv).rgb;
      col = col / (1.0 + col * 0.22);
      col *= 0.982 + 0.018 * sin(uv.y * 720.0 + uTime * 2.4);
    }

    col *= 0.94 + 0.06 * sin(uv.y * 620.0);

    // 圆角管面 + 边缘压暗
    vec2 q = abs(uv * 2.0 - 1.0);
    float corner = length(max(q - vec2(0.94), 0.0)) - 0.08;
    col *= 1.0 - smoothstep(0.0, 0.14, corner) * 0.9;

    // 玻璃上的一道斜反光
    float glare = smoothstep(0.5, 0.0, distance(vUv, vec2(0.3, 0.74)));
    col += glare * 0.035;

    gl_FragColor = vec4(col * uBright * uTint, 1.0);
  }
`;

/** 三台亮着的电视真的在放各自的片子：视频纹理，静音循环；离镜头太远就暂停，省解码 */
function HeroVideo({
  month,
  material,
  register,
}: {
  month: number;
  material: THREE.ShaderMaterial;
  register: (month: number, texture: THREE.VideoTexture) => void;
}) {
  const src = monthFilmSrc(month);
  const video = useVideoTexture(src, { muted: true, loop: true, start: true });

  useLayoutEffect(() => {
    video.colorSpace = THREE.SRGBColorSpace;
    video.anisotropy = 4;
    material.uniforms.uMap.value = video;
    material.uniforms.uMode.value = 3;
    material.uniforms.uBright.value = 0.86;
    material.userData.bright = 0.86;
    material.userData.amp = 0.012;
    register(month, video);
  }, [material, month, register, video]);

  return null;
}

function CrtSet({
  set,
  x,
  material,
  geometry,
  register,
}: {
  set: TvSet;
  /** 已经按屏幕方向换算过的横坐标 */
  x: number;
  material: THREE.ShaderMaterial;
  geometry: THREE.BufferGeometry;
  register: (month: number, texture: THREE.VideoTexture) => void;
}) {
  const glow = useMemo(getGlowTexture, []);

  return (
    <group
      position={[x, set.y, set.z]}
      rotation={[0, THREE.MathUtils.degToRad(set.ry), THREE.MathUtils.degToRad(set.rz)]}
      scale={set.s}
    >
      <mesh
        geometry={geometry}
        material={material}
        position={[0, HOLE_Y, 0.055]}
        raycast={NO_RAYCAST}
      />
      <sprite
        position={[0, HOLE_Y, -0.85]}
        scale={[3.1, 2.5, 1]}
        raycast={NO_RAYCAST}
      >
        <spriteMaterial
          map={glow}
          color={set.glow}
          transparent
          opacity={set.hero ? 0.42 : 0.1}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
          fog={false}
        />
      </sprite>
      <sprite
        position={[0, HOLE_Y, 0.14]}
        scale={[1.75, 1.36, 1]}
        raycast={NO_RAYCAST}
      >
        <spriteMaterial
          map={glow}
          color={set.glow}
          transparent
          opacity={set.hero ? 0.14 : 0.04}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
          toneMapped={false}
          fog={false}
        />
      </sprite>
      {set.hero && set.month !== null && <HeroVideo month={set.month} material={material} register={register} />}
      {set.hero && (
        <pointLight
          position={[0, HOLE_Y, 0.95]}
          color={set.glow}
          intensity={8}
          distance={4}
          decay={2}
        />
      )}
    </group>
  );
}

type CrtWallProps = {
  onHover: (month: number | null) => void;
  onSelect: (month: number) => void;
};

export function CrtWall({ onHover, onSelect }: CrtWallProps) {
  const bodyRef = useRef<THREE.InstancedMesh>(null);
  const heroVideos = useRef(new Map<number, THREE.VideoTexture>());
  const visibilityTick = useRef(0);
  const portrait = useThree((state) => state.size.height > state.size.width);

  const registerVideo = useCallback((month: number, texture: THREE.VideoTexture) => {
    heroVideos.current.set(month, texture);
  }, []);

  const bodyGeometry = useMemo(() => getBodyGeometry(), []);
  const screenGeometry = useMemo(() => getScreenGeometry(), []);

  const bodyMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.52,
        metalness: 0.09,
        envMapIntensity: 0.4,
      }),
    [],
  );

  const posters = useTexture(HERO_POSTERS);
  const posterMap = useMemo(() => {
    posters.forEach((texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
    });
    return new Map<number, THREE.Texture>([
      [3, posters[0]],
      [7, posters[1]],
      [11, posters[2]],
    ]);
  }, [posters]);

  const materials = useMemo(() => {
    return SETS.map((set, index) => {
      const mode = set.kind === "poster" ? 1 : set.kind === "bars" ? 2 : 0;
      const bright = set.kind === "poster" ? 1.0 : set.kind === "bars" ? 0.94 : 0.92;
      const material = new THREE.ShaderMaterial({
        uniforms: {
          uMap: { value: (set.month !== null && posterMap.get(set.month)) || null },
          uMode: { value: mode },
          uTime: { value: index * 0.37 },
          uBright: { value: bright },
          uTint: { value: new THREE.Color(set.kind === "snow" ? "#f2f7fb" : "#ffffff") },
        },
        vertexShader: CRT_VERT,
        fragmentShader: CRT_FRAG,
        fog: false,
        toneMapped: false,
      });
      material.userData.bright = bright;
      material.userData.phase = index * 1.7;
      material.userData.amp = set.kind === "snow" ? 0.07 : set.kind === "bars" ? 0.01 : 0.02;
      return material;
    });
  }, [posterMap]);

  useLayoutEffect(() => {
    const mesh = bodyRef.current;
    if (!mesh) return;

    const matrix = new THREE.Matrix4();
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const euler = new THREE.Euler();
    const color = new THREE.Color();

    SETS.forEach((set, index) => {
      euler.set(0, THREE.MathUtils.degToRad(set.ry), THREE.MathUtils.degToRad(set.rz));
      quaternion.setFromEuler(euler);
      position.set(worldX(set.x, portrait), set.y, set.z);
      scale.setScalar(set.s);
      matrix.compose(position, quaternion, scale);
      mesh.setMatrixAt(index, matrix);
      mesh.setColorAt(index, color.set(set.body));
    });

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [portrait]);

  useFrame((state) => {
    const time = state.clock.elapsedTime;
    materials.forEach((material) => {
      material.uniforms.uTime.value = time;
      const amp = (material.userData.amp as number) ?? 0;
      const phase = (material.userData.phase as number) ?? 0;
      const bright = (material.userData.bright as number) ?? 1;
      material.uniforms.uBright.value = bright * (1 - amplitudeFlicker(amp, time, phase));
    });

    // 镜头附近才播，远处三台片子不用同时解码
    if (time - visibilityTick.current > 0.5) {
      visibilityTick.current = time;
      heroVideos.current.forEach((texture, month) => {
        const set = setForMonth(month);
        const video = texture.image as HTMLVideoElement | undefined;
        if (!set || !video) return;
        const near = Math.abs(worldX(set.x, portrait) - state.camera.position.x) < (portrait ? 4.2 : 6.6);
        if (near && video.paused) void video.play().catch(() => {});
        if (!near && !video.paused) video.pause();
      });
    }
  });

  useEffect(() => {
    return () => {
      document.body.style.cursor = "";
    };
  }, []);

  const setAt = (instanceId: number | undefined) => {
    if (typeof instanceId !== "number") return null;
    return SETS[instanceId] ?? null;
  };

  const handleMove = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    const set = setAt(event.instanceId);
    if (set && set.month !== null) {
      document.body.style.cursor = "pointer";
      onHover(set.month);
    } else {
      document.body.style.cursor = "";
      onHover(null);
    }
  };

  const handleOut = () => {
    document.body.style.cursor = "";
    onHover(null);
  };

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    const set = setAt(event.instanceId);
    if (!set || set.month === null) return;
    event.stopPropagation();
    document.body.style.cursor = "";
    onSelect(set.month);
  };

  return (
    <group>
      <instancedMesh
        ref={bodyRef}
        args={[bodyGeometry, bodyMaterial, SETS.length]}
        frustumCulled={false}
        onPointerMove={handleMove}
        onPointerOut={handleOut}
        onClick={handleClick}
      />
      {SETS.map((set, index) => (
        <CrtSet
          key={set.id}
          set={set}
          x={worldX(set.x, portrait)}
          material={materials[index]}
          geometry={screenGeometry}
          register={registerVideo}
        />
      ))}
    </group>
  );
}

/** 显像管亮度的小抖动：雪花抖得重，海报只轻轻喘一口气 */
function amplitudeFlicker(amp: number, time: number, phase: number) {
  return amp * (0.5 + 0.5 * Math.sin(time * 2.1 + phase));
}
