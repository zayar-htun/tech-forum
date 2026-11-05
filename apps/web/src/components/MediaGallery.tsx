'use client';

import { useEffect, useRef, useState } from 'react';
import { Media } from '@/lib/types';

/** Shows a post's images (click to enlarge) and videos (with a player). */
export function MediaGallery({ media }: { media: Media[] }) {
  const images = media.filter((m) => m.type === 'image');
  const videos = media.filter((m) => m.type === 'video');
  const [open, setOpen] = useState<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open !== null && !d.open) d.showModal();
    if (open === null && d.open) d.close();
  }, [open]);

  if (media.length === 0) return null;

  return (
    <div className="gallery">
      {images.length > 0 && (
        <div className={`gallery-images count-${Math.min(images.length, 3)}`}>
          {images.map((m, i) => (
            <button key={m.id} type="button" className="gallery-image" onClick={() => setOpen(i)} aria-label={`Open image ${i + 1} of ${images.length}`}>
              <img src={m.url} alt={`Attached image ${i + 1}`} loading="lazy" />
            </button>
          ))}
        </div>
      )}

      {videos.map((m) => (
        <video key={m.id} className="gallery-video" src={m.url} controls preload="metadata" playsInline />
      ))}

      <dialog ref={dialog} className="lightbox" onClose={() => setOpen(null)} onClick={(e) => e.target === dialog.current && setOpen(null)}>
        {open !== null && images[open] && (
          <>
            <img src={images[open].url} alt={`Attached image ${open + 1}`} />
            <div className="lightbox-bar">
              {images.length > 1 && (
                <button type="button" onClick={() => setOpen((open - 1 + images.length) % images.length)} aria-label="Previous image">
                  ‹
                </button>
              )}
              <span>
                {open + 1} / {images.length}
              </span>
              {images.length > 1 && (
                <button type="button" onClick={() => setOpen((open + 1) % images.length)} aria-label="Next image">
                  ›
                </button>
              )}
              <a href={images[open].url} target="_blank" rel="noreferrer">
                Open original
              </a>
              <button type="button" onClick={() => setOpen(null)} aria-label="Close">
                ×
              </button>
            </div>
          </>
        )}
      </dialog>
    </div>
  );
}
