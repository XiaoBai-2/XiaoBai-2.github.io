import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";

interface ChapterLight {
  id: string;
  name: string;
  en: string;
  to: string;
  left: string;
  top: string;
  aria: string;
}

/*
 * 八个入口分三层错开，按落位是：
 * 上排左右（原声、拾光），中排左右（独白、放映），
 * 下沿横排四个（群像、剧照、滋味、创作）。
 * 避开中央已经烘焙好的英文标题；原声排第一，拾光收尾。
 * 平时留一层很淡的字，光标靠近时最近的那一个才亮起来。
 */
const LIGHTS: ChapterLight[] = [
  { id: "songs", name: "年度原声", en: "THE SOUNDTRACK", to: "/music", left: "7%", top: "66%", aria: "这一年每个月的歌" },
  { id: "questions", name: "年度独白", en: "SOLILOQUIES", to: "/questions", left: "14%", top: "79%", aria: "十二个问题与十二封回信" },
  { id: "group", name: "年度群像", en: "ENSEMBLE", to: "/gallery/group", left: "26.56%", top: "90%", aria: "这一年的合照" },
  { id: "food", name: "年度滋味", en: "TASTE & DAYS", to: "/gallery/food", left: "57.81%", top: "90%", aria: "这一年吃过的饭" },
  { id: "stills", name: "年度剧照", en: "STILLS", to: "/gallery/people", left: "42.19%", top: "90%", aria: "这一年一个人的照片" },
  { id: "creations", name: "年度创作", en: "CREATIONS", to: "/gallery/work", left: "73.44%", top: "90%", aria: "插画、表情包、网页与 AI 作品" },
  { id: "films", name: "年度放映", en: "SCREENING", to: "/videos", left: "86%", top: "79%", aria: "十二段会动的日子" },
  { id: "archive", name: "年度拾光", en: "PHOTO ARCHIVE", to: "/gallery", left: "93%", top: "66%", aria: "这一年留下的全部照片" },
];

const GLOW_RADIUS = 150;
const REST_COLOR = "#d9ad68";
const LIT_COLOR = "#f7d9a4";
const LIT_SHADOW =
  "0 0 10px rgba(255, 224, 172, 0.95), 0 0 28px rgba(240, 190, 112, 0.6), 0 2px 18px rgba(0, 0, 0, 0.45)";
/* 平时不显示，只有光标靠近、或者键盘聚焦时才亮起来。 */
/**
 * 桌面上入口平时半隐：公开给别人看时，第一次来的人至少能看见八个词在哪，
 * 鼠标靠近再全亮。原来的个人站是 0（完全隐形靠摸），模板里调到 0.26。
 */
const REST_OPACITY = 0.26;
const TOUCH_OPACITY = 0.72;

export default function ChapterLights() {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const [canHover, setCanHover] = useState(false);
  const labelsRef = useRef<Array<HTMLAnchorElement | null>>([]);
  const glowRef = useRef<HTMLDivElement | null>(null);
  const pointerRef = useRef({ x: -9999, y: -9999 });
  const frameRef = useRef(0);

  useEffect(() => {
    setMounted(true);
    const query = window.matchMedia("(hover: hover) and (pointer: fine)");
    const sync = () => setCanHover(query.matches);
    sync();
    query.addEventListener?.("change", sync);
    return () => query.removeEventListener?.("change", sync);
  }, []);

  useEffect(() => {
    if (!canHover) return;

    const render = () => {
      frameRef.current = 0;
      const glow = glowRef.current;
      const { x, y } = pointerRef.current;

      if (glow) {
        glow.style.opacity = "1";
        glow.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
      }

      let nearestId: string | null = null;
      let nearestDistance = GLOW_RADIUS;

      labelsRef.current.forEach((label, index) => {
        if (!label) return;
        const rect = label.getBoundingClientRect();
        const nearestX = Math.max(rect.left - x, 0, x - rect.right);
        const nearestY = Math.max(rect.top - y, 0, y - rect.bottom);
        const distance = Math.hypot(nearestX, nearestY);

        if (distance <= nearestDistance) {
          nearestDistance = distance;
          nearestId = LIGHTS[index].id;
        }
      });

      setActiveId((current) => (current === nearestId ? current : nearestId));
    };

    const onPointerMove = (event: PointerEvent) => {
      pointerRef.current = { x: event.clientX, y: event.clientY };
      if (!frameRef.current) frameRef.current = window.requestAnimationFrame(render);
    };

    const hide = () => {
      pointerRef.current = { x: -9999, y: -9999 };
      if (frameRef.current) {
        window.cancelAnimationFrame(frameRef.current);
        frameRef.current = 0;
      }
      if (glowRef.current) glowRef.current.style.opacity = "0";
      setActiveId(null);
    };

    const onPointerLeave = () => hide();
    const onBlur = () => hide();

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerleave", onPointerLeave);
    document.addEventListener("mouseleave", onPointerLeave);
    window.addEventListener("blur", onBlur);

    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerleave", onPointerLeave);
      document.removeEventListener("mouseleave", onPointerLeave);
      window.removeEventListener("blur", onBlur);
      if (frameRef.current) window.cancelAnimationFrame(frameRef.current);
    };
  }, [canHover]);

  return (
    <>
      {mounted && canHover
        ? createPortal(
            <div
              ref={glowRef}
              aria-hidden="true"
              className="pointer-events-none fixed left-0 top-0 z-[8] h-[380px] w-[380px] rounded-full opacity-0 mix-blend-screen transition-opacity duration-500"
              style={{
                background:
                  "radial-gradient(circle, rgba(255, 216, 150, 0.19) 0%, rgba(255, 178, 96, 0.09) 40%, rgba(255, 148, 68, 0) 72%)",
                filter: "blur(9px)",
              }}
            />,
            document.body,
          )
        : null}

      <nav aria-label="年度册目录" className="absolute inset-0 z-[3] hidden lg:block">
        {LIGHTS.map((light, index) => {
          const isActive = activeId === light.id;

          return (
            <Link
              key={light.id}
              ref={(node) => {
                labelsRef.current[index] = node;
              }}
              to={light.to}
              data-chapter-light={light.id}
              aria-label={`${light.name} · ${light.aria}`}
              onFocus={() => setActiveId(light.id)}
              onBlur={() =>
                setActiveId((current) => (current === light.id ? null : current))
              }
              className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-[0.3em] whitespace-nowrap rounded-sm px-2 py-1 transition-[opacity,color,text-shadow] duration-500 ease-out focus-visible:outline focus-visible:outline-1 focus-visible:outline-brass/70 focus-visible:outline-offset-4"
              style={{
                left: light.left,
                top: light.top,
                color: isActive ? LIT_COLOR : REST_COLOR,
                opacity: isActive ? 1 : canHover ? REST_OPACITY : TOUCH_OPACITY,
                textShadow: isActive ? LIT_SHADOW : "none",
              }}
            >
              <span className="font-serif-cn text-[clamp(1rem,1.65vw,1.5rem)] font-medium tracking-[0.26em]">
                {light.name}
              </span>
              <span className="font-display text-[clamp(0.48rem,0.6vw,0.58rem)] uppercase tracking-[0.32em] opacity-70">
                {light.en}
              </span>
            </Link>
          );
        })}
      </nav>

      <nav aria-label="年度册目录" className="relative z-[3] px-5 pb-[max(1.4rem,env(safe-area-inset-bottom))] pt-2 lg:hidden">
        <div className="grid grid-cols-2 gap-x-6 gap-y-3 border-t border-cream/12 pt-4">
          {LIGHTS.map((light) => (
            <Link
              key={light.id}
              to={light.to}
              data-chapter-light={light.id}
              className="flex flex-col gap-0.5 py-1"
            >
              <span className="font-serif-cn text-[15px] tracking-[0.18em] text-cream/75">
                {light.name}
              </span>
              <span className="font-display text-[7px] uppercase tracking-[0.26em] text-cream/32">
                {light.en}
              </span>
            </Link>
          ))}
        </div>
      </nav>
    </>
  );
}
