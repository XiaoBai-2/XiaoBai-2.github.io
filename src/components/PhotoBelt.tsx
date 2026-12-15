import { useMemo, type CSSProperties } from "react";
import type { GalleryPhoto } from "@/data/photos";

/**
 * 照片循环带 · 匀速向左流动（往左不断消失）
 *
 * 同一批照片复制两份，首尾相接，用 `translate3d(0 → -50%)` 让整条带子
 * 不停地往左流；左右边缘用蒙版淡出，所以照片在左边「消失」。
 *
 * 无缝的关键：每张 tile 用 `margin-right` 隔开（不用 flex gap），这样
 * 半条轨道正好等于一份照片的宽度，-50% 落点刚好是两份照片的接缝。
 */
export default function PhotoBelt({
  photos,
  onOpen,
}: {
  photos: GalleryPhoto[];
  onOpen: (photo: GalleryPhoto) => void;
}) {
  const duration = Math.max(42, Math.round(photos.length * 2.6));
  const beltStyle = { "--belt-duration": `${duration}s` } as CSSProperties;

  const doubled = useMemo(() => [...photos, ...photos], [photos]);

  return (
    <div className="belt" style={beltStyle}>
      <div className="belt-track">
        {doubled.map((photo, index) => (
          <button
            key={`${photo.id}-${index < photos.length ? 0 : 1}`}
            type="button"
            className="belt-tile"
            aria-label={photo.alt}
            onClick={() => onOpen(photo)}
          >
            <img src={photo.thumb} alt="" draggable={false} decoding="async" loading="lazy" />
          </button>
        ))}
      </div>
    </div>
  );
}