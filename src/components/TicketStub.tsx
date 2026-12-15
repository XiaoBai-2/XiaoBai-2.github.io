import { useEffect, useRef, useState, type MouseEvent } from "react";
import { motion, useAnimationControls, useReducedMotion } from "framer-motion";
import { Link } from "react-router-dom";
import type { Month } from "../data/album";

/*
 * 高级画廊档案卡：
 * 单张纸卡、顶部打孔、穿过孔洞的下垂细绳、纸面噪点、宋体标题。
 * 悬挂姿态用带阻尼的钟摆，而不是缩放/3D 倾斜。
 */

const TILTS = [-1.8, 1.2, -0.6, 1.7, -1.1, 0.4, 1.9, -1.5, 0.7, -0.3, 1.4, -1.0];

const MONTH_EN = [
  "JANUARY",
  "FEBRUARY",
  "MARCH",
  "APRIL",
  "MAY",
  "JUNE",
  "JULY",
  "AUGUST",
  "SEPTEMBER",
  "OCTOBER",
  "NOVEMBER",
  "DECEMBER",
];

function Cord() {
  return (
    <svg
      className="stub-cord"
      viewBox="0 0 360 40"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M -20 2 Q 180 70 380 2"
        fill="none"
        stroke="#17100b"
        strokeWidth="1"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d="M -20 1.4 Q 180 69.4 380 1.4"
        fill="none"
        stroke="rgba(255, 241, 218, 0.42)"
        strokeWidth="0.55"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function TicketBody({ month, expanded }: { month: Month; expanded: boolean }) {
  const number = String(month.number).padStart(2, "0");
  const monthEn = MONTH_EN[month.number - 1] ?? "";

  return (
    <>
      <span className="stub-grain tex-paper" aria-hidden="true" />
      <div className="stub-content">
        <div className="stub-meta">
          <span>ANNUAL ARCHIVE</span>
          <span>
            NO. {number} — {monthEn}
          </span>
        </div>

        <h3 className="stub-title">{month.name}</h3>

        <p className="stub-question">{month.question}</p>
        <p className="stub-answer">{month.content}</p>

        <footer className="stub-foot">
          <span className="stub-dash" aria-hidden="true" />
          <div className="stub-foot-row">
            <span className="stub-song">
              ♪ {month.songTitle}
              <i aria-hidden="true"> / </i>
              {month.songArtist}
            </span>
            {expanded ? (
              <Link
                to={`/month/${month.number}`}
                className="stub-read"
                onClick={(event) => event.stopPropagation()}
              >
                细读这一月 ↗
              </Link>
            ) : (
              <span className="stub-read">READ ↗</span>
            )}
          </div>
        </footer>
      </div>
    </>
  );
}

interface PaperTicketProps {
  month: Month;
  copy?: number;
  layoutId?: string;
  focusable?: boolean;
  onOpen?: (month: Month, rect: DOMRect) => void;
  expanded?: boolean;
  variant?: "wall" | "expanded";
}

export function PaperTicket({
  month,
  copy = 0,
  layoutId,
  focusable = true,
  onOpen,
  expanded = false,
  variant,
}: PaperTicketProps) {
  const reduced = useReducedMotion();
  const controls = useAnimationControls();
  const pointerDown = useRef<{ x: number; y: number } | null>(null);
  const isExpanded = expanded || variant === "expanded";
  const baseTilt = TILTS[(month.number - 1) % TILTS.length];

  const sway = () => {
    if (reduced || isExpanded) return;
    controls.start({
      rotate: [baseTilt, baseTilt + 2.4, baseTilt - 1.7, baseTilt + 1.15, baseTilt - 0.55, baseTilt],
      transition: {
        duration: 2.4,
        times: [0, 0.18, 0.4, 0.6, 0.8, 1],
        ease: "easeInOut",
      },
    });
  };

  const settle = () => {
    if (reduced || isExpanded) return;
    controls.start({
      rotate: baseTilt,
      transition: { type: "spring", stiffness: 62, damping: 9, mass: 0.9 },
    });
  };

  const handleClick = (event: MouseEvent<HTMLElement>) => {
    if (isExpanded || !onOpen) return;
    const down = pointerDown.current;
    pointerDown.current = null;
    if (down) {
      const distance = Math.hypot(event.clientX - down.x, event.clientY - down.y);
      if (distance > 6) return;
    }
    onOpen(month, event.currentTarget.getBoundingClientRect());
  };

  const Card = (isExpanded ? motion.div : motion.button) as typeof motion.button;

  return (
    <Card
      type={isExpanded ? undefined : "button"}
      layoutId={isExpanded ? undefined : layoutId}
      data-copy={copy}
      className={`stub-card${isExpanded ? " stub-card--expanded" : ""}`}
      initial={{ rotate: isExpanded ? 0 : baseTilt }}
      animate={controls}
      style={{
        transformOrigin: "50% 18px",
        rotate: isExpanded ? 0 : baseTilt,
      }}
      onHoverStart={sway}
      onHoverEnd={settle}
      onFocus={sway}
      onBlur={settle}
      onPointerDown={(event) => {
        if (!isExpanded) pointerDown.current = { x: event.clientX, y: event.clientY };
      }}
      onClick={handleClick}
      tabIndex={isExpanded || !focusable ? -1 : 0}
      role={isExpanded ? "article" : undefined}
      aria-haspopup={isExpanded ? undefined : "dialog"}
      aria-label={
        isExpanded
          ? `第${month.number}问 · ${month.name}`
          : `第${month.number}问 · ${month.name}，展开档案卡读全文`
      }
    >
      {!isExpanded && <Cord />}
      <span className="stub-paper">
        <TicketBody month={month} expanded={isExpanded} />
      </span>
      <span className="stub-hole" aria-hidden="true" />
      <span className="stub-contact" aria-hidden="true" />
    </Card>
  );
}

/* ------------------------------------------------------------------ */

interface TicketOverlayProps {
  month: Month;
  layoutId?: string;
  originRect?: { x: number; y: number; width: number; height: number };
  closing?: boolean;
  onClose: () => void;
}

type ShrinkTarget = {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
};

export function TicketOverlay({
  month,
  layoutId,
  originRect,
  closing = false,
  onClose,
}: TicketOverlayProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [shrink, setShrink] = useState<ShrinkTarget | null>(null);

  useEffect(() => {
    if (!closing || !originRect) {
      setShrink(null);
      return;
    }
    const card = cardRef.current;
    if (!card) return;
    const rect = card.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    setShrink({
      x: originRect.x - rect.x,
      y: originRect.y - rect.y,
      scaleX: originRect.width / rect.width,
      scaleY: originRect.height / rect.height,
    });
  }, [closing, originRect]);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const closeButton = closeRef.current;
    const panel = panelRef.current;
    const body = document.body;
    const previousOverflow = body.style.overflow;
    body.style.overflow = "hidden";

    const focusable = (): HTMLElement[] => {
      if (!panel) return [];
      return Array.from(
        panel.querySelectorAll<HTMLElement>(
          'button, a[href], [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((node) => node.offsetParent !== null);
    };

    closeButton?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusable();
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      body.style.overflow = previousOverflow;
      previous?.focus?.();
    };
  }, []);

  return (
    <motion.div
      className="stub-modal"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      role="dialog"
      aria-modal="true"
      aria-label={`第${month.number}问 · ${month.name}`}
    >
      <motion.button
        type="button"
        className="stub-scrim"
        aria-label="关闭"
        tabIndex={-1}
        initial={{ opacity: 0 }}
        animate={{ opacity: closing ? 0 : 1 }}
        transition={{ duration: 0.3 }}
        onClick={onClose}
      />

      <div className="stub-modal-inner" ref={panelRef}>
        <button
          ref={closeRef}
          type="button"
          className="stub-close"
          onClick={onClose}
          aria-label="关闭档案卡"
          style={{
            opacity: closing ? 0 : 1,
            pointerEvents: closing ? "none" : undefined,
          }}
        >
          ×
        </button>

        <motion.div
          ref={cardRef}
          layoutId={layoutId}
          animate={
            shrink
              ? { ...shrink, opacity: 0 }
              : { x: 0, y: 0, scaleX: 1, scaleY: 1, opacity: 1 }
          }
          transition={
            shrink
              ? {
                  duration: 0.42,
                  ease: [0.32, 0, 0.2, 1],
                  opacity: {
                    delay: 0.18,
                    duration: 0.16,
                    ease: "easeOut",
                  },
                }
              : { type: "spring", stiffness: 260, damping: 30, mass: 0.9 }
          }
          style={{ transformOrigin: shrink ? "top left" : "50% 50%" }}
          className={closing ? "stub-modal-card is-closing" : "stub-modal-card"}
        >
          <PaperTicket month={month} variant="expanded" focusable={false} />
        </motion.div>
      </div>
    </motion.div>
  );
}