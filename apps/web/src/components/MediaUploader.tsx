'use client';

import { Dispatch, DragEvent, SetStateAction, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';

// Keep in sync with api/src/storage/media-rules.ts
const MB = 1024 * 1024;
const RULES: Record<string, { type: 'image' | 'video'; max: number }> = {
  'image/jpeg': { type: 'image', max: 10 * MB },
  'image/png': { type: 'image', max: 10 * MB },
  'image/webp': { type: 'image', max: 10 * MB },
  'image/gif': { type: 'image', max: 10 * MB },
  'video/mp4': { type: 'video', max: 100 * MB },
  'video/webm': { type: 'video', max: 100 * MB },
  'video/quicktime': { type: 'video', max: 100 * MB },
};
export const MAX_FILES = 5;

export interface UploadItem {
  id: string;
  name: string;
  type: 'image' | 'video';
  /** Local preview while uploading */
  preview: string;
  status: 'uploading' | 'done' | 'error';
  progress: number;
  /** Storage key, sent with the post once uploaded */
  key?: string;
  error?: string;
}

interface Presign {
  key: string;
  uploadUrl: string;
  method: 'PUT';
  headers: Record<string, string>;
}

/** PUT the file to the signed link, reporting progress (fetch can't report upload progress). */
function putWithProgress(p: Presign, file: File, onProgress: (pct: number) => void) {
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
 * Pick or drop images/videos. Each file uploads straight away
 * (API gives a signed link → browser PUTs the file to S3 / local storage).
 */
export function MediaUploader({
  items,
  setItems,
  token,
}: {
  items: UploadItem[];
  setItems: Dispatch<SetStateAction<UploadItem[]>>;
  token: string | null;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [notice, setNotice] = useState('');

  // free the preview memory when leaving the page
  const itemsRef = useRef(items);
  itemsRef.current = items;
  useEffect(() => () => itemsRef.current.forEach((i) => URL.revokeObjectURL(i.preview)), []);

  const update = (id: string, patch: Partial<UploadItem>) =>
    setItems((list) => list.map((i) => (i.id === id ? { ...i, ...patch } : i)));

  async function upload(item: UploadItem, file: File) {
    try {
      const p = await api<Presign>('/uploads/presign', { method: 'POST', body: { contentType: file.type, size: file.size }, token });
      await putWithProgress(p, file, (progress) => update(item.id, { progress }));
      update(item.id, { status: 'done', progress: 100, key: p.key });
    } catch (e) {
      update(item.id, { status: 'error', error: (e as Error).message });
    }
  }

  function addFiles(files: FileList | File[]) {
    setNotice('');
    const room = MAX_FILES - items.length;
    const picked = Array.from(files);
    if (picked.length > room) setNotice(`You can attach up to ${MAX_FILES} files. Only the first ${Math.max(room, 0)} were added.`);

    for (const file of picked.slice(0, Math.max(room, 0))) {
      const rule = RULES[file.type];
      if (!rule) {
        setNotice(`“${file.name}” isn't supported. Use JPG, PNG, WebP or GIF images, or MP4, WebM or MOV videos.`);
        continue;
      }
      if (file.size > rule.max) {
        setNotice(`“${file.name}” is too big. Images can be up to 10 MB and videos up to 100 MB.`);
        continue;
      }
      const item: UploadItem = {
        id: crypto.randomUUID(),
        name: file.name,
        type: rule.type,
        preview: URL.createObjectURL(file),
        status: 'uploading',
        progress: 0,
      };
      setItems((list) => [...list, item]);
      upload(item, file);
    }
  }

  function remove(id: string) {
    setItems((list) => {
      const gone = list.find((i) => i.id === id);
      if (gone) URL.revokeObjectURL(gone.preview);
      return list.filter((i) => i.id !== id);
    });
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
  }

  return (
    <div className="uploader">
      {items.length < MAX_FILES && (
        <div
          className={`dropzone ${dragging ? 'is-dragging' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <rect x="3" y="4" width="18" height="16" rx="2" />
            <circle cx="9" cy="10" r="2" />
            <path d="M21 16l-5-5-9 9" />
          </svg>
          <p>
            <button type="button" className="link-btn" onClick={() => input.current?.click()}>
              Choose photos or videos
            </button>{' '}
            or drag them here
          </p>
          <p className="field-hint">
            Up to {MAX_FILES} files. Images up to 10 MB, videos up to 100 MB.
          </p>
          <input
            ref={input}
            type="file"
            multiple
            hidden
            accept={Object.keys(RULES).join(',')}
            onChange={(e) => {
              if (e.target.files) addFiles(e.target.files);
              e.target.value = ''; // allow choosing the same file again
            }}
          />
        </div>
      )}

      {notice && (
        <p className="field-hint upload-notice" role="status">
          {notice}
        </p>
      )}

      {items.length > 0 && (
        <ul className="upload-list">
          {items.map((i) => (
            <li key={i.id} className={`upload-item is-${i.status}`}>
              <div className="upload-thumb">
                {i.type === 'image' ? <img src={i.preview} alt="" /> : <video src={`${i.preview}#t=0.1`} muted preload="metadata" />}
                {i.type === 'video' && <span className="upload-kind">Video</span>}
                {i.status === 'uploading' && (
                  <span className="upload-progress" aria-label={`Uploading ${i.progress}%`}>
                    <span style={{ width: `${i.progress}%` }} />
                  </span>
                )}
              </div>
              <div className="upload-meta">
                <span className="upload-name" title={i.name}>
                  {i.name}
                </span>
                <span className="upload-status">
                  {i.status === 'uploading' && `Uploading ${i.progress}%`}
                  {i.status === 'done' && '✓ Uploaded'}
                  {i.status === 'error' && (i.error ?? 'Upload failed')}
                </span>
              </div>
              <button type="button" className="upload-remove" onClick={() => remove(i.id)} aria-label={`Remove ${i.name}`}>
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
