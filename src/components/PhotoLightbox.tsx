import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent as ReactKeyboardEvent, TouchEvent as ReactTouchEvent } from "react";
import { ArrowGlyph, CloseGlyph } from "@/components/Glyph";
import type { GalleryPhoto } from "@/data/photos";

type PhotoLightboxProps = {
  photos: GalleryPhoto[];
  index: number;
  onClose: () => void;
  onIndex: (next: number) => void;
};

/**
 * 全屏看照片：一张大图、可以前后翻。
 *
 * 只负责「看」：分类筛选和瀑布流在 GalleryPage，隧道在 PhotoTunnel，
 * 两边共用这一层。图没加载完时先用缩略图垫底，翻页时预取左右两张。
 */
export default function PhotoLightbox({ photos, index, onClose, onIndex }: PhotoLightboxProps) {
  const photo = photos[index];
  const total = photos.length;
  const hasMany = total > 1;

  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const restoreRef = useRef<HTMLElement | null>(null);
  const touchRef = useRef<{ x: number; y: number } | null>(null);
  const [loaded, setLoaded] = useState(false);

  /* 换照片就收起上一张的 loaded 状态，缩略图先垫着 */
  useEffect(() => {
    setLoaded(false);
  }, [photo?.id]);

  /* 锁背景滚动，并把焦点收进灯箱；关闭后还给原来那个格子 */
  useEffect(() => {
    restoreRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const body = document.body;
    const previousOverflow = body.style.overflow;
    const previousPadding = body.style.paddingRight;
    const scrollbar = window.innerWidth - document.documentElement.clientWidth;
    body.style.overflow = "hidden";
    if (scrollbar > 0) body.style.paddingRight = `${scrollbar}px`;
    closeRef.current?.focus();

    return () => {
      body.style.overflow = previousOverflow;
      body.style.paddingRight = previousPadding;
      restoreRef.current?.focus?.();
    };
  }, []);

  const go = (delta: number) => {
    if (!hasMany) return;
    onIndex((index + delta + total) % total);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      switch (event.key) {
        case "Escape":
          event.preventDefault();
          onClose();
          break;
        case "ArrowRight":
          event.preventDefault();
          go(1);
          break;
        case "ArrowLeft":
          event.preventDefault();
          go(-1);
          break;
        default:
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  /* 预取相邻两张，翻页时不用等 */
  useEffect(() => {
    if (!photo || !hasMany) return;
    const neighbours = [photos[(index + 1) % total], photos[(index - 1 + total) % total]];
    const images = neighbours
      .filter((item): item is GalleryPhoto => Boolean(item))
      .map((item) => {
        const image = new Image();
        image.src = item.src;
        return image;
      });
    return () => {
      images.forEach((image) => {
        image.onload = null;
        image.src = "";
      });
    };
  }, [hasMany, index, photo, photos, total]);

  if (!photo) return null;

  const onSwipeStart = (event: ReactTouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0];
    touchRef.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
  };

  const onSwipeEnd = (event: ReactTouchEvent<HTMLDivElement>) => {
    const start = touchRef.current;
    touchRef.current = null;
    const touch = event.changedTouches[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.15) return;
    go(dx < 0 ? 1 : -1);
  };

  /* 简单的焦点循环：Tab 不跑出这层 */
  const onPanelKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Tab") return;
    const buttons = Array.from(
      panelRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [],
    );
    if (!buttons.length) return;
    const first = buttons[0];
    const last = buttons[buttons.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || !panelRef.current?.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && !panelRef.current?.contains(active)) {
      event.preventDefault();
      first.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <div
      className="lightbox"
      role="dialog"
      aria-modal="true"
      aria-label="查看照片"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        className="lightbox-panel"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={onPanelKeyDown}
      >
        <div
          className="lightbox-stage"
          data-loaded={loaded || undefined}
          onTouchStart={onSwipeStart}
          onTouchEnd={onSwipeEnd}
        >
          <img
            key={photo.id}
            className="lightbox-photo"
            src={photo.src}
            alt={photo.alt}
            draggable={false}
            decoding="async"
            onLoad={() => setLoaded(true)}
          />

          <button
            ref={closeRef}
            type="button"
            className="lightbox-close"
            onClick={onClose}
            aria-label="关闭大图"
          >
            <CloseGlyph />
          </button>

          {hasMany ? (
            <>
              <button
                type="button"
                className="lightbox-arrow lightbox-prev"
                onClick={() => go(-1)}
                aria-label="上一张"
              >
                <ArrowGlyph />
              </button>
              <button
                type="button"
                className="lightbox-arrow lightbox-next"
                onClick={() => go(1)}
                aria-label="下一张"
              >
                <ArrowGlyph direction="right" />
              </button>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
