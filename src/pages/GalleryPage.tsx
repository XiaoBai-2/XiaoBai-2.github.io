import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import PhotoLightbox from "@/components/PhotoLightbox";
import { ArrowGlyph } from "@/components/Glyph";
import NegativeFilm from "@/components/NegativeFilm";
import { album } from "@/data/album";
import {
  allPhotosInFlow,
  CATEGORIES,
  photosFor,
  type GalleryPhoto,
} from "@/data/photos";

const PAGE_SIZE = 48;

function photoRatio(photo: GalleryPhoto) {
  if (photo.width && photo.height) return photo.width / photo.height;
  if (photo.aspect === "portrait") return 3 / 4;
  if (photo.aspect === "square") return 1;
  return 3 / 2;
}

function useColumnCount() {
  const [columns, setColumns] = useState(() =>
    typeof window === "undefined"
      ? 4
      : window.innerWidth < 620
        ? 1
        : window.innerWidth < 980
          ? 2
          : window.innerWidth < 1360
            ? 3
            : 4,
  );

  useEffect(() => {
    const update = () => {
      const width = window.innerWidth;
      setColumns(width < 620 ? 1 : width < 980 ? 2 : width < 1360 ? 3 : 4);
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  return columns;
}

type GalleryTileProps = {
  photo: GalleryPhoto;
  eager: boolean;
  onOpen: (photo: GalleryPhoto) => void;
};

function GalleryTile({ photo, eager, onOpen }: GalleryTileProps) {
  return (
    <button
      type="button"
      className="gallery-tile"
      onClick={() => onOpen(photo)}
      aria-label={`放大照片：${photo.alt}`}
    >
      <span className="gallery-tile-frame">
        <NegativeFilm
          className="gallery-tile-film"
          src={photo.thumb}
          alt={photo.alt}
          code=""
          frame=""
          eager={eager}
          ratio={
            photo.width && photo.height
              ? `${photo.width} / ${photo.height}`
              : undefined
          }
        />
      </span>
    </button>
  );
}

/**
 * 照片 · 全部影集（/gallery）
 *
 * 每一个类别都能单独看（`?c=people|scenery|food|group|work`），默认全部。
 * 图按真实宽高比排进瀑布流，滚到底自动续一页；点开是共用的大图灯箱。
 * 3D 隧道在 /tunnel/1，吃同一份照片数据。
 */
export default function GalleryPage() {
  const photos = allPhotosInFlow;
  const columnCount = useColumnCount();

  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  useEffect(() => {
    document.title = `全部照片 · ${album.meta.title}`;
    const previous = document.body.style.backgroundColor;
    const previousScheme = document.documentElement.style.colorScheme;
    document.body.style.backgroundColor = "#0d0305";
    document.documentElement.style.colorScheme = "dark";
    return () => {
      document.body.style.backgroundColor = previous;
      document.documentElement.style.colorScheme = previousScheme;
    };
  }, []);

  const indexById = useMemo(
    () => new Map(photos.map((photo, index) => [photo.id, index])),
    [photos],
  );

  const openPhoto = useCallback(
    (photo: GalleryPhoto) => {
      const index = indexById.get(photo.id);
      if (index !== undefined) setLightboxIndex(index);
    },
    [indexById],
  );

  /* 按真实比例把这一批照片分进最短的一栏，宽度相同 → 高度就是比例 */
  const columns = useMemo(() => {
    const buckets = Array.from({ length: columnCount }, () => [] as GalleryPhoto[]);
    const heights = new Array(columnCount).fill(0);
    const count = Math.min(visibleCount, photos.length);
    for (let index = 0; index < count; index += 1) {
      const photo = photos[index];
      let target = 0;
      for (let column = 1; column < columnCount; column += 1) {
        if (heights[column] < heights[target]) target = column;
      }
      buckets[target].push(photo);
      heights[target] += 1 / photoRatio(photo) + 0.08;
    }
    return buckets;
  }, [columnCount, photos, visibleCount]);

  const hasMore = visibleCount < photos.length;
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!hasMore) return;
    const node = sentinelRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        setVisibleCount((count) => Math.min(count + PAGE_SIZE, photos.length));
      },
      { rootMargin: "700px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, photos.length, visibleCount]);

  return (
    <main className="reel-page gallery-page" aria-label="全部照片">
      <div className="reel-bg" aria-hidden="true">
        <img src="/images/inner-bg.webp" alt="" fetchPriority="high" decoding="async" />
      </div>
      <div className="reel-vignette" aria-hidden="true" />
      <div className="reel-grain film-grain" aria-hidden="true" />

      <div className="gallery-clean-bar">
        <Link to="/" aria-label="返回年度册" className="reel-back">
          <ArrowGlyph />
        </Link>
        <Link
          to="/tunnel/1"
          className="gallery-tunnel-link"
          aria-label="全部照片 · 光影隧道"
        >
          全部照片 · 光影隧道 <span aria-hidden="true">→</span>
        </Link>
      </div>

      <nav className="reel-shell gallery-doors gallery-doors-bare" aria-label="五类影集">
        {CATEGORIES.map((item) => {
          const cover = photosFor(item.id)[0];
          return (
            <Link
              key={item.id}
              to={`/gallery/${item.id}`}
              className="gallery-door gallery-door-bare"
              aria-label={`${item.label}影集`}
            >
              {cover ? (
                <NegativeFilm
                  className="gallery-door-film"
                  src={cover.thumb}
                  alt=""
                  code=""
                  frame=""
                  ariaHidden
                  ratio={
                    cover.width && cover.height
                      ? `${cover.width} / ${cover.height}`
                      : undefined
                  }
                />
              ) : null}
            </Link>
          );
        })}
      </nav>

      <div className="reel-shell gallery-body">
        {photos.length ? (
          <>
            <div
              className="gallery-columns"
              style={{ "--gallery-cols": columnCount } as React.CSSProperties}
            >
              {columns.map((column, columnIndex) => (
                <div className="gallery-column" key={columnIndex}>
                  {column.map((photo) => {
                    const index = indexById.get(photo.id) ?? 0;
                    return (
                      <GalleryTile
                        key={photo.id}
                        photo={photo}
                        eager={index < 12}
                        onOpen={openPhoto}
                      />
                    );
                  })}
                </div>
              ))}
            </div>

            <div ref={sentinelRef} className="gallery-loadmore" aria-hidden="true">
              {hasMore ? <i className="gallery-loadmore-dot" /> : null}
            </div>
          </>
        ) : (
          <div className="gallery-empty" aria-hidden="true" />
        )}
      </div>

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
