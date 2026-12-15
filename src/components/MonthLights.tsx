import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { useTurntable } from "@/audio/turntable";
import { chapterLabel, months } from "@/data/album";

interface MonthPosition {
  month: number;
  left: string;
  top: string;
}

/*
 * 月份藏在画面四周的空白里：左侧 1–4 月、底部 5–8 月、右侧 9–12 月。
 * 用百分比定位，避免压到中央的底图标题。
 */
const POSITIONS: MonthPosition[] = [
  { month: 1, left: "8%", top: "35%" },
  { month: 2, left: "12%", top: "52%" },
  { month: 3, left: "8%", top: "68%" },
  { month: 4, left: "14%", top: "81%" },
  { month: 5, left: "32%", top: "88%" },
  { month: 6, left: "44%", top: "90%" },
  { month: 7, left: "56%", top: "90%" },
  { month: 8, left: "68%", top: "88%" },
  { month: 9, left: "92%", top: "35%" },
  { month: 10, left: "88%", top: "52%" },
  { month: 11, left: "92%", top: "68%" },
  { month: 12, left: "86%", top: "81%" },
];

const GLOW_RADIUS = 150;
const REST_COLOR = "#d9ad68";
const LIT_COLOR = "#f7d9a4";
const REST_SHADOW = "0 0 10px rgba(217, 173, 104, 0.3)";
const LIT_SHADOW =
  "0 0 10px rgba(255, 224, 172, 0.95), 0 0 28px rgba(240, 190, 112, 0.6), 0 2px 18px rgba(0, 0, 0, 0.45)";

export default function MonthLights() {
  const navigate = useNavigate();
  const { selectMonth } = useTurntable();
  const [activeMonths, setActiveMonths] = useState<number[]>([]);
  const labelsRef = useRef<Array<HTMLButtonElement | null>>([]);
  const glowRef = useRef<HTMLDivElement | null>(null);
  const pointerRef = useRef({ x: -9999, y: -9999 });
  const frameRef = useRef(0);

  useEffect(() => {
    const setActiveIfChanged = (next: number[]) => {
      setActiveMonths((current) => {
        if (current.length === next.length && next.every((month) => current.includes(month))) {
          return current;
        }
        return next;
      });
    };

    const render = () => {
      frameRef.current = 0;
      const glow = glowRef.current;
      const { x, y } = pointerRef.current;

      if (glow) {
        glow.style.opacity = "1";
        glow.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
      }

      let nearestMonth: number | null = null;
      let nearestDistance = GLOW_RADIUS;

      labelsRef.current.forEach((label, index) => {
        if (!label) return;
        const rect = label.getBoundingClientRect();
        const nearestX = Math.max(rect.left - x, 0, x - rect.right);
        const nearestY = Math.max(rect.top - y, 0, y - rect.bottom);
        const distance = Math.hypot(nearestX, nearestY);

        // 150px 内只保留最近的一颗，避免相邻月份一起亮。
        if (distance <= nearestDistance) {
          nearestDistance = distance;
          nearestMonth = POSITIONS[index].month;
        }
      });

      setActiveIfChanged(nearestMonth === null ? [] : [nearestMonth]);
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
      setActiveIfChanged([]);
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
  }, []);

  return (
    <>
      {createPortal(
        <div
          ref={glowRef}
          aria-hidden="true"
          className="pointer-events-none fixed left-0 top-0 z-[2] h-[380px] w-[380px] rounded-full opacity-0 mix-blend-screen transition-opacity duration-500"
          style={{
            background:
              "radial-gradient(circle, rgba(255, 216, 150, 0.19) 0%, rgba(255, 178, 96, 0.09) 40%, rgba(255, 148, 68, 0) 72%)",
            filter: "blur(9px)",
          }}
        />,
        document.body,
      )}

      <nav aria-label="十二问快捷入口" className="absolute inset-0 z-[3]">
        {POSITIONS.map((position, index) => {
          const month = months.find((item) => item.number === position.month);
          if (!month) return null;
          const isActive = activeMonths.includes(month.number);

          return (
            <button
              key={month.id}
              ref={(node) => {
                labelsRef.current[index] = node;
              }}
              type="button"
              data-month-light={month.number}
              data-keyword={month.keyword}
              aria-label={`${chapterLabel(month.number)} · ${month.keyword}`}
              onClick={() => {
                // 点哪个词都进唱片页，中间那张钉在这一问的唱片上；
                // 要不要落针出声，交给唱片页上的拨片和播放键
                selectMonth(month.number);
                navigate(`/music/${month.number}`);
              }}
              onFocus={() => setActiveMonths([month.number])}
              onBlur={() =>
                setActiveMonths((current) => current.filter((number) => number !== month.number))
              }
              className="absolute z-[3] flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-[0.3em] whitespace-nowrap rounded-sm px-2 py-1 transition-[opacity,color,text-shadow] duration-500 ease-out focus-visible:outline focus-visible:outline-1 focus-visible:outline-brass/70 focus-visible:outline-offset-4"
              style={{
                left: position.left,
                top: position.top,
                color: isActive ? LIT_COLOR : REST_COLOR,
                // 没被光照到的字完全藏起来，只有最近的那一个亮
                opacity: isActive ? 1 : 0,
                textShadow: isActive ? LIT_SHADOW : REST_SHADOW,
              }}
            >
              <span className="font-serif-cn text-[clamp(1.02rem,1.65vw,1.55rem)] font-medium tracking-[0.26em]">
                {month.name}
              </span>
              <span className="font-display text-[clamp(0.5rem,0.62vw,0.6rem)] uppercase tracking-[0.34em] opacity-70">
                {month.nameEn}
              </span>
            </button>
          );
        })}
      </nav>
    </>
  );
}