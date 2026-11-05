// What users may upload. Change the limits here.

export const MAX_FILES_PER_POST = 5;

const MB = 1024 * 1024;

/** Allowed file types → kind, file extension and max size. */
export const ALLOWED_MEDIA: Record<string, { type: 'image' | 'video'; ext: string; maxBytes: number }> = {
  'image/jpeg': { type: 'image', ext: 'jpg', maxBytes: 10 * MB },
  'image/png': { type: 'image', ext: 'png', maxBytes: 10 * MB },
  'image/webp': { type: 'image', ext: 'webp', maxBytes: 10 * MB },
  'image/gif': { type: 'image', ext: 'gif', maxBytes: 10 * MB },
  'video/mp4': { type: 'video', ext: 'mp4', maxBytes: 100 * MB },
  'video/webm': { type: 'video', ext: 'webm', maxBytes: 100 * MB },
  'video/quicktime': { type: 'video', ext: 'mov', maxBytes: 100 * MB },
};

export const MIME_BY_EXT: Record<string, string> = Object.fromEntries(
  Object.entries(ALLOWED_MEDIA).map(([mime, r]) => [r.ext, mime]),
);

/** Keys we create always look like this (also blocks "../" tricks). */
export const KEY_PATTERN = /^media\/[0-9a-f-]{36}\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.(jpg|png|webp|gif|mp4|webm|mov)$/;

export function describeLimit(mime: string) {
  const r = ALLOWED_MEDIA[mime];
  return r ? `${r.maxBytes / MB} MB` : '';
}