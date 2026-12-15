import { useEffect, useMemo, useState } from "react";
import PhotoLightbox from "@/components/PhotoLightbox";
import PhotoTunnel from "@/components/PhotoTunnel";
import { album } from "@/data/album";
import { allPhotosInFlow, type GalleryPhoto } from "@/data/photos";

/**
 * 光影隧道（/tunnel/1）
 *
 * 全部照片按日期排成一线，一张不落地排进 3D 隧道；点任意一帧，
 * 用的还是全量照片的大图灯箱，可以一路翻到别的照片。
 */
export default function TunnelPage() {
  const photos = allPhotosInFlow;
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const indexById = useMemo(
    () => new Map(photos.map((photo, index) => [photo.id, index])),
    [photos],
  );

  useEffect(() => {
    document.title = `光影隧道 · ${album.meta.title}`;
    const previous = document.body.style.backgroundColor;
    document.body.style.backgroundColor = "#120507";
    return () => {
      document.body.style.backgroundColor = previous;
    };
  }, []);

  const openPhoto = (photo: GalleryPhoto) => {
    const index = indexById.get(photo.id);
    if (index !== undefined) setLightboxIndex(index);
  };

  return (
    <>
      <PhotoTunnel photos={photos} onPhotoClick={openPhoto} />
      {lightboxIndex !== null ? (
        <PhotoLightbox
          photos={photos}
          index={lightboxIndex}
          onClose={() => setLightboxIndex(null)}
          onIndex={setLightboxIndex}
        />
      ) : null}
    </>
  );
}
