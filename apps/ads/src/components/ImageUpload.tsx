'use client';

import { useRef, useState } from 'react';
import { api } from '@/lib/api';

const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const MAX = 5 * 1024 * 1024;

interface Presign {
  key: string;
  uploadUrl: string;
  method: 'PUT';
  headers: Record<string, string>;
  publicUrl: string;
}

/** PUT the file to the signed link, reporting progress. */
function put(p: Presign, file: File, onProgress: (pct: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(p.method, p.uploadUrl);
    for (const [k, v] of Object.entries(p.headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error('Upload failed. Please try again.')));
    xhr.onerror = () => reject(new Error('Upload failed. Check your connection and try again.'));
    xhr.send(file);
  });
}

/**
 * One image (ad picture or logo). Uploads straight away with the same signed-link
 * flow as forum posts, then reports { key, url } to the form.
 */
export function ImageUpload({
  id,
  label,
  hint,
  shape,
  value,
  onChange,
  token,
}: {
  id: string;
  label: string;
  hint: string;
  shape: 'wide' | 'square';
  value: { key: string | null; url: string | null };
  onChange: (v: { key: string | null; url: string | null }) => void;
  token: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState('');

  async function pick(file: File | undefined) {
    if (!file) return;
    setError('');
    if (!TYPES.includes(file.type)) return setError('Use a JPG, PNG, WebP or GIF image.');
    if (file.size > MAX) return setError('This image is too big. The limit is 5 MB.');
    setProgress(0);
    try {
      const p = await api<Presign>('/uploads/presign', { method: 'POST', token, body: { contentType: file.type, size: file.size } });
      await put(p, file, setProgress);
      onChange({ key: p.key, url: p.publicUrl });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setProgress(null);
      if (input.current) input.current.value = '';
    }
  }

  return (
    <div className="field">
      <span className="field-label">
        <span>
          {label} <span className="optional">optional</span>
        </span>
      </span>
      <div className={`img-up img-up-${shape} ${value.url ? 'has-img' : ''}`}>
        {value.url ? (
          <img src={value.url} alt="" />
        ) : (
          <button type="button" className="img-up-empty" onClick={() => input.current?.click()} disabled={progress !== null}>
            {progress !== null ? (
              <span>Uploading… {progress}%</span>
            ) : (
              <>
                <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <rect x="3" y="4" width="18" height="16" rx="2" />
                  <circle cx="9" cy="10" r="2" />
                  <path d="m21 16-5-5-9 9" />
                </svg>
                <span>Upload {shape === 'square' ? 'logo' : 'image'}</span>
              </>
            )}
          </button>
        )}
        {value.url && (
          <div className="img-up-actions">
            <button type="button" onClick={() => input.current?.click()}>
              Change
            </button>
            <button type="button" onClick={() => onChange({ key: null, url: null })}>
              Remove
            </button>
          </div>
        )}
        <input ref={input} id={id} type="file" accept={TYPES.join(',')} hidden onChange={(e) => pick(e.target.files?.[0])} />
      </div>
      <span className={`field-hint ${error ? 'field-error' : ''}`}>{error || hint}</span>
    </div>
  );
}
