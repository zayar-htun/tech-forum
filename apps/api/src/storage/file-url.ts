/**
 * The public link of an uploaded file, built from its key every time it is shown.
 * Only the key matters, so changing S3_PUBLIC_URL (or moving to another bucket/CDN)
 * updates every image on the site after a restart. Nothing in the database needs changing.
 */
const driver = () => (process.env.STORAGE_DRIVER === 's3' ? 's3' : 'local');

function base(): string {
  if (driver() === 's3') {
    const bucket = process.env.S3_BUCKET ?? '';
    const region = process.env.S3_REGION ?? process.env.AWS_REGION ?? 'me-central-1';
    return (process.env.S3_PUBLIC_URL || `https://${bucket}.s3.${region}.amazonaws.com`).replace(/\/+$/, '');
  }
  return `${(process.env.API_PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? 4000}`).replace(/\/+$/, '')}/uploads`;
}

/** key → full URL ("media/u1/2026/11/abc.jpg" → "https://media.example.com/media/u1/2026/11/abc.jpg") */
export function fileUrl(key: string): string {
  return `${base()}/${key.replace(/^\/+/, '')}`;
}

/** Use the key when there is one; otherwise keep the saved link (e.g. a Google profile photo). */
export function urlFromKey(key: string | null | undefined, saved: string | null | undefined): string | null {
  return key ? fileUrl(key) : saved ?? null;
}
