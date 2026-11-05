'use client';

import { PointerEvent as ReactPointerEvent, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api, ApiError } from '@/lib/api';
import { Profile } from '@/lib/types';
import { Avatar } from './Avatar';
import { Alert, Button } from './ui';

const VIEW = 280; // crop window size on screen (px)
const OUT = 512; // saved photo size (px), sharp on any screen
const MAX_ZOOM = 4;
const MAX_FILE = 15 * 1024 * 1024; // the original from the phone/camera; the saved photo is ~50 KB

interface Presign {
  key: string;
  uploadUrl: string;
  method: 'PUT';
  headers: Record<string, string>;
}

/**
 * Profile photo: shows the current photo with "Upload / Change / Remove".
 * A chosen picture opens a crop window (drag to move, slider or wheel to zoom);
 * only the cropped 512×512 square is uploaded.
 */
export function AvatarEditor({
  profile,
  token,
  onChanged,
}: {
  profile: Profile;
  token: string;
  onChanged: (p: Profile) => Promise<void> | void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<HTMLImageElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function choose(file: File | undefined) {
    if (input.current) input.current.value = '';
    if (!file) return;
    setError('');
    if (!file.type.startsWith('image/')) return setError('Choose a photo (JPG, PNG or WebP).');
    if (file.size > MAX_FILE) return setError('This photo is too big. Choose one under 15 MB.');
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => setPicked(img);
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setError("This photo can't be opened here. Try a JPG or PNG.");
    };
    img.src = url;
  }

  function closeCrop() {
    if (picked) URL.revokeObjectURL(picked.src);
    setPicked(null);
  }

  async function save(blob: Blob) {
    setBusy(true);
    setError('');
    try {
      const p = await api<Presign>('/uploads/presign', { method: 'POST', token, body: { contentType: 'image/jpeg', size: blob.size } });
      const put = await fetch(p.uploadUrl, { method: p.method, headers: p.headers, body: blob });
      if (!put.ok) throw new Error('Upload failed. Please try again.');
      const updated = await api<Profile>('/users/me/avatar', { method: 'PUT', token, body: { key: p.key } });
      closeCrop();
      await onChanged(updated);
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : 'Could not save the photo');
    }
    setBusy(false);
  }

  async function remove() {
    if (!window.confirm('Remove your profile photo?')) return;
    setBusy(true);
    setError('');
    try {
      await onChanged(await api<Profile>('/users/me/avatar', { method: 'DELETE', token }));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not remove the photo');
    }
    setBusy(false);
  }

  return (
    <div className="avatar-editor">
      <button
        type="button"
        className="avatar-edit-btn"
        onClick={() => input.current?.click()}
        disabled={busy}
        aria-label={profile.avatarUrl ? 'Change profile photo' : 'Upload a profile photo'}
      >
        <Avatar name={profile.name} src={profile.avatarUrl} size="xl" />
        <span className="avatar-edit-cam" aria-hidden>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
            <circle cx="12" cy="13" r="3.5" />
          </svg>
        </span>
      </button>
      <div className="avatar-edit-actions">
        <button type="button" className="link-btn" onClick={() => input.current?.click()} disabled={busy}>
          {profile.avatarUrl ? 'Change photo' : 'Add a photo'}
        </button>
        {profile.avatarUrl && (
          <button type="button" className="link-btn link-muted" onClick={remove} disabled={busy}>
            Remove
          </button>
        )}
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" hidden onChange={(e) => choose(e.target.files?.[0])} />
      {error && !picked && <Alert>{error}</Alert>}
      {picked && <CropDialog img={picked} busy={busy} error={error} onCancel={closeCrop} onSave={save} />}
    </div>
  );
}

/** Square crop with a round guide. Drag to move; slider, mouse wheel or +/- to zoom; arrow keys to nudge. */
function CropDialog({
  img,
  busy,
  error,
  onCancel,
  onSave,
}: {
  img: HTMLImageElement;
  busy: boolean;
  error: string;
  onCancel: () => void;
  onSave: (blob: Blob) => void;
}) {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const base = Math.max(VIEW / w, VIEW / h); // smallest size that still fills the circle
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 }); // offset of the image centre from the window centre
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const scale = base * zoom;

  /** keep the image covering the whole window */
  const clamp = useCallback(
    (p: { x: number; y: number }, s = scale) => {
      const mx = (w * s - VIEW) / 2;
      const my = (h * s - VIEW) / 2;
      return { x: Math.max(-mx, Math.min(mx, p.x)), y: Math.max(-my, Math.min(my, p.y)) };
    },
    [w, h, scale],
  );

  const zoomTo = (z: number) => {
    const next = Math.max(1, Math.min(MAX_ZOOM, z));
    setZoom(next);
    setPos((p) => clamp({ x: (p.x * next) / zoom, y: (p.y * next) / zoom }, base * next));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onCancel();
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [busy, onCancel]);

  const down = (e: ReactPointerEvent) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { x: pos.x, y: pos.y, px: e.clientX, py: e.clientY };
  };
  const move = (e: ReactPointerEvent) => {
    if (!drag.current) return;
    setPos(clamp({ x: drag.current.x + e.clientX - drag.current.px, y: drag.current.y + e.clientY - drag.current.py }));
  };
  const up = () => (drag.current = null);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 20 : 5;
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[e.key]) {
      e.preventDefault();
      setPos((p) => clamp({ x: p.x + moves[e.key][0], y: p.y + moves[e.key][1] }));
    } else if (e.key === '+' || e.key === '=') zoomTo(zoom + 0.1);
    else if (e.key === '-') zoomTo(zoom - 0.1);
  };

  function crop() {
    // the part of the original photo that is inside the window
    const size = VIEW / scale;
    const sx = (w - size) / 2 - pos.x / scale;
    const sy = (h - size) / 2 - pos.y / scale;
    const canvas = document.createElement('canvas');
    canvas.width = OUT;
    canvas.height = OUT;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff'; // transparent PNGs get a white background
    ctx.fillRect(0, 0, OUT, OUT);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, size, size, 0, 0, OUT, OUT);
    canvas.toBlob((blob) => blob && onSave(blob), 'image/jpeg', 0.9);
  }

  // rendered at the end of <body>, so nothing on the page can sit on top of it
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && !busy && onCancel()}>
      <div className="modal crop-modal" role="dialog" aria-modal="true" aria-labelledby="crop-title">
        <h2 id="crop-title">Position your photo</h2>
        <p className="muted crop-hint">Drag to move. Use the slider to zoom.</p>

        <div
          className="crop-view"
          style={{ width: VIEW, height: VIEW }}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onWheel={(e) => zoomTo(zoom - e.deltaY * 0.002)}
          onKeyDown={onKeyDown}
          tabIndex={0}
          role="application"
          aria-label="Photo crop area. Arrow keys move the photo, plus and minus zoom."
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={img.src}
            alt=""
            draggable={false}
            style={{
              width: w * scale,
              height: h * scale,
              transform: `translate(${(VIEW - w * scale) / 2 + pos.x}px, ${(VIEW - h * scale) / 2 + pos.y}px)`,
            }}
          />
          <span className="crop-ring" aria-hidden />
        </div>

        <label className="crop-zoom">
          <span aria-hidden>−</span>
          <input type="range" min={1} max={MAX_ZOOM} step={0.01} value={zoom} onChange={(e) => zoomTo(Number(e.target.value))} aria-label="Zoom" />
          <span aria-hidden>+</span>
        </label>

        {error && <Alert>{error}</Alert>}
        <div className="modal-actions">
          <Button variant="ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={crop} disabled={busy} autoFocus>
            {busy ? 'Saving…' : 'Save photo'}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
