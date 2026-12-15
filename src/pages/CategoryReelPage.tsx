import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import PhotoLightbox from "@/components/PhotoLightbox";
import { ArrowGlyph } from "@/components/Glyph";
import NegativeFilm from "@/components/NegativeFilm";
import {
  CATEGORIES,
  CATEGORY_BY_ID,
  isCategory,
  photosFor,
  type GalleryPhoto,
  type PhotoCategory,
} from "@/data/photos";

const GAP = 26;
const EDGE = 0.06;
const LOOP_COUNT = 24;
const BLANK =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

function photoRatio(photo: GalleryPhoto) {
  if (photo.width && photo.height) return photo.width / photo.height;
  if (photo.aspect === "portrait") return 3 / 4;
  if (photo.aspect === "square") return 1;
  return 3 / 2;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/**
 * 单类照片的横向长河。
 *
 * 滚轮向下 -> 整条照片往左走；横向拖拽也一样。两套照片首尾相接，
 * 所以滑到本类末尾不会露出空白，第一张会接着出现。累计滑满一整类
 * （一圈）后，画面交给年度册首页。
 */
export default function CategoryReelPage() {
  const { category: raw } = useParams<{ category: string }>();
  const category = isCategory(raw) ? (raw as PhotoCategory) : null;
  const navigate = useNavigate();

  const photos = useMemo(() => {
    if (!category) return [];
    return [...photosFor(category)].sort((a, b) => {
      const left = a.date || "9999-99-99";
      const right = b.date || "9999-99-99";
      return left === right ? a.id.localeCompare(b.id) : left.localeCompare(right);
    });
  }, [category]);

  const meta = category ? CATEGORY_BY_ID.get(category) : null;

  const [viewport, setViewport] = useState(() => ({
    width: typeof window === "undefined" ? 1440 : window.innerWidth,
    height: typeof window === "undefined" ? 900 : window.innerHeight,
  }));
  const [loadedUntil, setLoadedUntil] = useState(() => Math.min(36, photos.length));
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const trackRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLElement>(null);
  const targetRef = useRef(0);
  const currentRef = useRef(0);
  const dragRef = useRef<{ x: number; target: number } | null>(null);
  const movedRef = useRef(false);
  const lightboxRef = useRef<number | null>(null);
  const loadedUntilRef = useRef(loadedUntil);
  const leavingRef = useRef(false);
  const leaveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onResize = () => setViewport({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    lightboxRef.current = lightboxIndex;
  }, [lightboxIndex]);

  useEffect(() => {
    const next = Math.min(36, photos.length);
    loadedUntilRef.current = next;
    setLoadedUntil(next);
  }, [photos.length]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  const geometry = useMemo(() => {
    if (!photos.length) return { cards: [] as Array<{ width: number; height: number }>, width: 0 };
    const baseHeight = clamp(viewport.height * 0.46, 260, 560);
    const maxWidth = Math.min(viewport.width * 0.82, baseHeight * 1.9);
    const cards = photos.map((photo) => {
      const width = clamp(baseHeight * photoRatio(photo), 148, maxWidth);
      return { width: Math.round(width), height: Math.round(width / photoRatio(photo)) };
    });
    const width = cards.reduce((sum, card) => sum + card.width + GAP, 0);
    return { cards, width };
  }, [photos, viewport]);

  const setWidth = geometry.width;

  const triggerLeave = useCallback(() => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    setLeaving(true);
    leaveTimerRef.current = window.setTimeout(() => {
      navigate("/", { replace: false });
    }, 1280);
  }, [navigate]);

  /* 滚轮：向下就把照片往左推；速度跟滚轮力度走，带一点阻尼 */
  useEffect(() => {
    if (!setWidth) return;
    const onWheel = (event: WheelEvent) => {
      if (lightboxRef.current !== null || leavingRef.current) return;
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
      const delta = Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
      targetRef.current = clamp(targetRef.current + delta * unit * 3.2, 0, setWidth);
    };
    window.addEventListener("wheel", onWheel, { passive: false });
    return () => window.removeEventListener("wheel", onWheel);
  }, [setWidth]);

  /* 一帧一帧把照片追到目标位置 */
  useEffect(() => {
    if (!setWidth) return;
    targetRef.current = 0;
    currentRef.current = 0;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let raf = 0;
    const tick = () => {
      const diff = targetRef.current - currentRef.current;
      currentRef.current += reduce ? diff : diff * 0.17;
      if (Math.abs(diff) < 0.02) currentRef.current = targetRef.current;

      const travel = clamp(currentRef.current, 0, setWidth);
      if (trackRef.current) {
        trackRef.current.style.transform = `translate3d(${Math.round(EDGE * window.innerWidth - travel)}px, 0, 0)`;
      }

      const lap = clamp(targetRef.current / setWidth, 0, 1);
      if (fillRef.current) fillRef.current.style.transform = `scaleX(${lap.toFixed(4)})`;
      void lap;

      /* 照片是横向排列的，浏览器自己的懒加载不认 transform；这里按进度
         提前把后面 36 张的 src 挂上去，滚到哪儿都不会剩空相框。 */
      if (photos.length) {
        const visible = Math.floor((clamp(currentRef.current, 0, setWidth) / setWidth) * photos.length);
        const next = Math.min(photos.length, Math.max(36, visible + 36));
        if (next > loadedUntilRef.current) {
          loadedUntilRef.current = next;
          setLoadedUntil(next);
        }
      }

      if (targetRef.current >= setWidth - 0.5) triggerLeave();
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [setWidth, triggerLeave, photos.length]);

  useEffect(() => {
    return () => {
      if (leaveTimerRef.current !== null) window.clearTimeout(leaveTimerRef.current);
    };
  }, []);

  /* 键盘也能走：方向键 / 空格 */
  useEffect(() => {
    if (!setWidth) return;
    const onKey = (event: KeyboardEvent) => {
      if (lightboxRef.current !== null || leavingRef.current) return;
      const step = window.innerWidth * 0.56;
      switch (event.key) {
        case "ArrowRight":
        case "ArrowDown":
        case " ":
          event.preventDefault();
          targetRef.current = clamp(targetRef.current + step, 0, setWidth);
          break;
        case "ArrowLeft":
        case "ArrowUp":
          event.preventDefault();
          targetRef.current = clamp(targetRef.current - step, 0, setWidth);
          break;
        case "Home":
          event.preventDefault();
          targetRef.current = 0;
          break;
        case "Escape":
          event.preventDefault();
          triggerLeave();
          break;
        default:
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setWidth, triggerLeave]);

  if (!category || !meta) {
    return <Navigate to="/gallery" replace />;
  }

  const openPhoto = (index: number) => {
    if (movedRef.current) return;
    setLightboxIndex(((index % photos.length) + photos.length) % photos.length);
  };

  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (lightboxIndex !== null || leavingRef.current) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragRef.current = { x: event.clientX, target: targetRef.current };
    movedRef.current = false;
    setDragging(true);
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dx = event.clientX - dragRef.current.x;
    if (Math.abs(dx) > 5) movedRef.current = true;
    targetRef.current = clamp(dragRef.current.target - dx * 1.5, 0, setWidth);
  };

  const endDrag = () => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setDragging(false);
    window.setTimeout(() => {
      movedRef.current = false;
    }, 0);
  };

  const renderCard = (photo: GalleryPhoto, index: number, copy: number) => {
    const size = geometry.cards[index];
    if (!size) return null;
    const shouldLoad = copy === 0 ? index < loadedUntil : index < LOOP_COUNT;
    return (
      <button
        key={`${copy}-${photo.id}`}
        type="button"
        className="river-card"
        style={{ width: size.width }}
        onClick={() => openPhoto(index)}
        tabIndex={copy === 1 ? -1 : 0}
        aria-label={`放大照片：${photo.alt || meta.label}`}
      >
        <NegativeFilm
          className="river-card-film"
          src={shouldLoad ? photo.thumb : BLANK}
          alt={photo.alt || photo.caption || `${meta.label}照片`}
          code=""
          frame=""
          ariaHidden={copy === 1}
          eager
          ratio={
            photo.width && photo.height
              ? `${photo.width} / ${photo.height}`
              : undefined
          }
        />
      </button>
    );
  };

  return (
    <main className={`river-page${dragging ? " is-dragging" : ""}${leaving ? " is-leaving" : ""}`}>
      <div className="reel-bg river-bg" aria-hidden="true">
        {photos[0] ? <img src={photos[0].thumb} alt="" /> : null}
      </div>
      <div className="reel-vignette" aria-hidden="true" />
      <div className="reel-grain tex-noise" aria-hidden="true" />

      <header className="river-top river-top-bare">
        <Link to="/" className="reel-back" aria-label="返回年度册">
          <ArrowGlyph />
        </Link>
        <Link to="/gallery" className="gallery-tunnel-icon" aria-label="全部照片">
          <span className="gallery-grid-icon" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
        </Link>
      </header>

      <div
        className="river-stage"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        aria-label={`${meta.label}的照片，滚轮或拖动向左浏览`}
      >
        <div className="river-track" ref={trackRef}>
          <div className="river-copy">{photos.map((photo, index) => renderCard(photo, index, 0))}</div>
          {/* 末尾再接一小段开头，滑到底时不会露出空白，直接交回年度册 */}
          <div className="river-copy river-copy-loop" aria-hidden="true">
            {photos.slice(0, Math.min(LOOP_COUNT, photos.length)).map((photo, index) =>
              renderCard(photo, index, 1),
            )}
          </div>
        </div>

        <div className="river-hud">
          <nav className="river-dots" aria-label="五类影集">
            {CATEGORIES.map((item) => {
              const cover = photosFor(item.id)[0];
              return (
                <Link
                  key={item.id}
                  to={`/gallery/${item.id}`}
                  className={`river-dot${item.id === category ? " is-active" : ""}`}
                  aria-current={item.id === category ? "page" : undefined}
                  aria-label={`${item.label}影集`}
                >
                  {cover ? <img src={cover.thumb} alt="" loading="lazy" decoding="async" /> : null}
                </Link>
              );
            })}
          </nav>
          <div className="river-progress" aria-hidden="true">
            <i ref={fillRef} />
          </div>
        </div>
      </div>

      {leaving ? (
        <div className="river-handoff" aria-hidden="true" />
      ) : null}

      {lightboxIndex !== null ? (
        <PhotoLightbox
          photos={photos}
          index={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onIndex={setLightboxIndex}
        />
      ) : null}
    </main>
  );
}
