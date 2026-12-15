import { Canvas } from "@react-three/fiber";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import "../components/tvwall/tvwall.css";
import { TvWallScene } from "../components/tvwall/TvWallScene";
import {
  WALL,
  clamp,
  heroSets,
  posterUrl,
  setForMonth,
} from "../components/tvwall/setData";
import { album, getMonth, monthFilmSrc, pad2 } from "../data/album";

const SECTION_COUNT = WALL.sections;
const SEGMENTS = WALL.sections;
const HERO_MONTHS = new Set(heroSets().map((set) => set.month));

export default function TvWallPage() {
  const rootRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLSpanElement>(null);
  const counterRef = useRef<HTMLSpanElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  // 交给 three 的帧循环读取：不触发 React 重渲染，拖动因此足够跟手
  const progress = useRef(0);
  const pointer = useRef({ x: 0, y: 0 });
  const focus = useRef({ x: 0, y: 0, amount: 0 });
  const interacted = useRef(false);
  const dragging = useRef(false);
  const suppressClick = useRef(false);

  const activeRef = useRef<number | null>(null);
  const [active, setActive] = useState<number | null>(null);
  const [hoverMonth, setHoverMonth] = useState<number | null>(null);
  const [started, setStarted] = useState(false);

  const rig = useMemo(
    () => ({ progress, pointer, focus, interacted }),
    [],
  );

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  // 标题 + 锁滚动 + 恢复
  useEffect(() => {
    const previousTitle = document.title;
    document.title = `电视墙 · ${album.meta.title}`;
    document.documentElement.classList.add("tvwall-lock");
    return () => {
      document.title = previousTitle;
      document.documentElement.classList.remove("tvwall-lock");
    };
  }, []);

  // 进度条、段号直接写 DOM，不参与 React 渲染
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const value = progress.current;
      if (barRef.current) barRef.current.style.transform = `scaleX(${value.toFixed(4)})`;
      if (counterRef.current) {
        const index = Math.min(SECTION_COUNT, Math.floor(value * SECTION_COUNT) + 1);
        counterRef.current.textContent = pad2(index);
      }
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, []);

  // 开场提示：第一次操作后淡出，没人动也会在七秒后自己退场
  useEffect(() => {
    const timer = window.setTimeout(() => setStarted(true), 7000);
    return () => window.clearTimeout(timer);
  }, []);

  // 拖动 / 滚轮 / 键盘：全部写在 DOM 上，three 只负责读 ref
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    let lastX = 0;
    let travelled = 0;

    const updatePointer = (event: PointerEvent) => {
      pointer.current.x = (event.clientX / window.innerWidth) * 2 - 1;
      pointer.current.y = -((event.clientY / window.innerHeight) * 2 - 1);
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0 || activeRef.current) return;
      dragging.current = true;
      suppressClick.current = false;
      travelled = 0;
      lastX = event.clientX;
      updatePointer(event);
      setStarted(true);
      interacted.current = true;
    };

    const onPointerMove = (event: PointerEvent) => {
      updatePointer(event);
      if (!dragging.current) return;
      const dx = event.clientX - lastX;
      lastX = event.clientX;
      travelled += Math.abs(dx);
      if (travelled > 8) suppressClick.current = true;
      // 手机上屏宽只有桌面的四分之一，同样的手速要滑得更远，所以灵敏度按窄屏放大
      const dragScale = window.innerWidth < 720 ? 0.0011 : 0.00085;
      progress.current = clamp(progress.current - dx * dragScale);
    };

    const onPointerUp = () => {
      dragging.current = false;
    };

    const onWheel = (event: WheelEvent) => {
      if (activeRef.current) return;
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
      const delta =
        Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      progress.current = clamp(progress.current + delta * unit * 0.00042);
      setStarted(true);
      interacted.current = true;
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setActive(null);
        return;
      }
      if (activeRef.current) return;
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        event.preventDefault();
        const step = event.key === "ArrowRight" ? 0.035 : -0.035;
        progress.current = clamp(progress.current + step);
        setStarted(true);
        interacted.current = true;
      }
      if (event.key === "Home") progress.current = 0;
      if (event.key === "End") progress.current = 1;
    };

    root.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    root.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKeyDown);

    return () => {
      root.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      root.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  // 打开全屏层时把焦点交给关闭按钮
  useEffect(() => {
    if (!active) return;
    const frame = requestAnimationFrame(() => closeRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [active]);

  useEffect(() => {
    document.body.style.overflow = active ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [active]);

  const handleHover = useCallback((month: number | null) => {
    setHoverMonth(month);
    const set = month === null ? null : setForMonth(month);
    const hero = month !== null && HERO_MONTHS.has(month);
    focus.current.amount = hero ? 1 : 0;
    if (set) {
      focus.current.x = set.x;
      focus.current.y = set.y;
    }
  }, []);

  const handleSelect = useCallback((month: number) => {
    if (suppressClick.current) return;
    setStarted(true);
    setActive(month);
  }, []);

  // 开发环境给自动化脚本留一个钩子（生产构建里整段不生效）
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    const win = window as unknown as Record<string, unknown>;
    win.__tvwall = {
      to: (value: number) => {
        progress.current = clamp(value);
        interacted.current = true;
      },
      project: (month: number) =>
        (win.__tvwallProject as ((m: number) => unknown) | undefined)?.(month) ?? null,
      close: () => setActive(null),
      progress: () => progress.current,
    };
    return () => {
      delete win.__tvwall;
    };
  }, []);

  const activeMonth = active === null ? null : getMonth(active);
  const activePoster = active === null ? null : posterUrl(active);
  // 片子按 /videos/MM.mp4 约定取；album.json 里的 film 有就优先用
  const activeFilm = activeMonth ? monthFilmSrc(activeMonth.number) : null;
  const hoveredMonth = hoverMonth === null ? null : getMonth(hoverMonth);
  const hoveredHero = hoverMonth !== null && HERO_MONTHS.has(hoverMonth);

  return (
    <div className="tvwall-root" ref={rootRef}>
      <Canvas
        className="tvwall-canvas"
        dpr={[1, 1.5]}
        camera={{ fov: WALL.fov, position: [0, WALL.camY, WALL.camZ], near: 0.1, far: 140 }}
        gl={{ antialias: true, powerPreference: "high-performance" }}
        onCreated={({ gl }) => {
          gl.toneMappingExposure = 1.05;
        }}
      >
        <color attach="background" args={["#000000"]} />
        <Suspense fallback={null}>
          <TvWallScene rig={rig} onHover={handleHover} onSelect={handleSelect} />
        </Suspense>
      </Canvas>

      {/* 屏幕四周压暗，像隔着一层玻璃看房间 */}
      <div className="tvwall-vignette" aria-hidden="true" />

      <header className="tvwall-hud">
        <Link to="/" className="tvwall-brand">
          <span className="tvwall-brand-title">{album.meta.title}</span>
          <span className="tvwall-brand-sub">THE SIXTH GALLERY · CRT</span>
        </Link>
        <div className="tvwall-hud-right">
          <Link to="/videos" className="tvwall-back">
            ← 放映厅
          </Link>
          <div className="tvwall-counter" aria-label="墙段进度">
            <span ref={counterRef}>01</span>
            <span className="tvwall-counter-total">/ {SEGMENTS}</span>
          </div>
        </div>
      </header>

      <div className={`tvwall-intro${started ? " is-out" : ""}`}>
        <p className="tvwall-kicker">MEMORY WALL · CRT · 1996</p>
        <h1 className="tvwall-title">
          记忆<span>显像管</span>
        </h1>
        <p className="tvwall-lede">
          十二台老显像管，一台一月，排在一间黑屋子里。
          <br />
          只有三台还亮着——3 月、7 月、11 月。其余全是雪花，还在响。
        </p>
      </div>

      <div className="tvwall-hint">
        <span className="tvwall-hint-key">
          <span className="tvwall-hint-wide">拖动 / 滚轮</span>
          <span className="tvwall-hint-touch">左右滑动</span>
        </span>
        <span className="tvwall-hint-text">横向漫游 · 点击任意一台</span>
      </div>

      {hoveredMonth && (
        <div className="tvwall-hover">
          <span className="tvwall-hover-index">CH {pad2(hoveredMonth.number)}</span>
          <span className="tvwall-hover-name">{hoveredMonth.name}</span>
          <span className="tvwall-hover-en">{hoveredMonth.nameEn}</span>
          <span className="tvwall-hover-play">{hoveredHero ? "点击放映" : "点击查看"}</span>
        </div>
      )}

      <div className="tvwall-progress" aria-hidden="true">
        <span ref={barRef} className="tvwall-progress-bar" />
        <span className="tvwall-progress-ticks" />
      </div>

      {active && activeMonth && (
        <div
          className="tvwall-overlay"
          role="dialog"
          aria-modal="true"
          aria-label={`第 ${pad2(activeMonth.number)} 段 ${activeMonth.name}`}
          onClick={() => setActive(null)}
        >
          <div className="tvwall-player" onClick={(event) => event.stopPropagation()}>
            <div className="tvwall-player-head">
              <div className="tvwall-player-meta">
                <span className="tvwall-player-index">第 {pad2(activeMonth.number)} 段</span>
                <h2 className="tvwall-player-title">{activeMonth.name}</h2>
                <span className="tvwall-player-en">{activeMonth.nameEn}</span>
              </div>
              <button
                ref={closeRef}
                type="button"
                className="tvwall-close"
                onClick={() => setActive(null)}
              >
                关闭 <span aria-hidden="true">×</span>
              </button>
            </div>

            <div className="tvwall-screen">
              <video
                key={activeFilm ?? activeMonth.number}
                src={activeFilm ?? undefined}
                poster={activePoster ?? undefined}
                controls
                autoPlay
                playsInline
                preload="metadata"
              />
              <span className="tvwall-screen-scanlines" aria-hidden="true" />
            </div>

            <div className="tvwall-player-foot">
              <span>CH {pad2(activeMonth.number)} · SIGNAL OK</span>
              <Link to={`/month/${activeMonth.number}`} className="tvwall-player-link">
                读这一段的文字 →
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
