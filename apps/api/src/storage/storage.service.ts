import { BadRequestException, Injectable, Logger, PayloadTooLargeException } from '@nestjs/common';
import { HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { awsCredentials } from '../common/aws-credentials';
import { createHmac, randomUUID, timingSafeEqual } from 'crypto';
import { mkdir, stat, writeFile } from 'fs/promises';
import { dirname, join } from 'path';
import { fileUrl } from './file-url';
import { ALLOWED_MEDIA, describeLimit, KEY_PATTERN, MIME_BY_EXT } from './media-rules';

/** Upload links work for 10 minutes. */
const LINK_SECONDS = 600;

export interface PresignedUpload {
  key: string;
  /** The browser sends the file here with an HTTP PUT */
  uploadUrl: string;
  method: 'PUT';
  /** Headers the browser must send with the PUT */
  headers: Record<string, string>;
  /** Where the file can be viewed after upload */
  publicUrl: string;
  type: 'image' | 'video';
}

/**
 * Where uploaded images/videos are stored.
 *
 *   STORAGE_DRIVER=s3     → your Amazon S3 bucket (production)
 *   STORAGE_DRIVER=local  → the api/uploads folder, served at /uploads (development, the default)
 *
 * Either way the browser uploads the file directly with a signed PUT link,
 * so the code for the website is the same.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger('Storage');
  readonly driver = process.env.STORAGE_DRIVER === 's3' ? 's3' : 'local';

  // ----- S3 settings -----
  private readonly bucket = process.env.S3_BUCKET ?? '';
  private readonly region = process.env.S3_REGION ?? process.env.AWS_REGION ?? 'me-central-1';
  // the S3 IAM user (separate from the email user)
  private readonly s3 = this.driver === 's3' ? new S3Client({ region: this.region, credentials: awsCredentials('S3') }) : null;

  // ----- local settings -----
  readonly localDir = join(process.cwd(), 'uploads');
  private readonly apiPublicUrl = (process.env.API_PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? 4000}`).replace(/\/$/, '');
  private readonly secret = process.env.JWT_SECRET ?? 'dev-only-secret-change-me';

  constructor() {
    if (this.driver === 's3' && !this.bucket) throw new Error('STORAGE_DRIVER=s3 but S3_BUCKET is not set');
    this.logger.log(this.driver === 's3' ? `Uploads go to S3 bucket "${this.bucket}" (${this.region})` : `Uploads go to ${this.localDir} (local development mode)`);
  }

  /** Step 1: check the file type/size and create a signed upload link. */
  async presign(userId: string, contentType: string, size: number): Promise<PresignedUpload> {
    const rule = ALLOWED_MEDIA[contentType];
    if (!rule) throw new BadRequestException('Only JPG, PNG, WebP, GIF images and MP4, WebM, MOV videos are allowed');
    if (size > rule.maxBytes) throw new PayloadTooLargeException(`This file is too big. The limit is ${describeLimit(contentType)}.`);

    const now = new Date();
    const key = `media/${userId}/${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${randomUUID()}.${rule.ext}`;
    const headers = { 'Content-Type': contentType };

    let uploadUrl: string;
    if (this.s3) {
      // ContentLength is part of the signature, so S3 rejects a file of a different size.
      uploadUrl = await getSignedUrl(
        this.s3,
        new PutObjectCommand({ Bucket: this.bucket, Key: key, ContentType: contentType, ContentLength: size }),
        // Also sign Content-Type, so the browser must upload exactly this type.
        { expiresIn: LINK_SECONDS, signableHeaders: new Set(['content-type']) },
      );
    } else {
      const exp = Math.floor(Date.now() / 1000) + LINK_SECONDS;
      const sig = this.sign(key, contentType, size, exp);
      const q = new URLSearchParams({ key, size: String(size), exp: String(exp), sig });
      uploadUrl = `${this.apiPublicUrl}/api/uploads/local?${q}`;
    }
    return { key, uploadUrl, method: 'PUT', headers, publicUrl: this.publicUrl(key), type: rule.type };
  }

  /** Step 2: after upload, confirm the file is really there. Returns its real size and type. */
  async inspect(key: string): Promise<{ size: number; contentType: string } | null> {
    if (!KEY_PATTERN.test(key)) return null;
    try {
      if (this.s3) {
        const head = await this.s3.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
        return { size: head.ContentLength ?? 0, contentType: head.ContentType ?? '' };
      }
      const info = await stat(join(this.localDir, key));
      return { size: info.size, contentType: MIME_BY_EXT[key.split('.').pop()!] ?? '' };
    } catch {
      return null; // not uploaded (or no permission)
    }
  }

  publicUrl(key: string) {
    return fileUrl(key);
  }

  // ---------- local development driver ----------

  /** Save a file sent to PUT /api/uploads/local (only used when STORAGE_DRIVER=local). */
  async saveLocal(params: { key: string; size: string; exp: string; sig: string }, contentType: string, body: unknown) {
    const { key, sig } = params;
    const size = Number(params.size);
    const exp = Number(params.exp);
    if (this.driver !== 'local') throw new BadRequestException('Local uploads are turned off');
    if (!KEY_PATTERN.test(key) || !sig || !Number.isFinite(size) || !Number.isFinite(exp)) throw new BadRequestException('Bad upload link');
    if (exp < Date.now() / 1000) throw new BadRequestException('This upload link has expired. Please try again.');
    const expected = this.sign(key, contentType, size, exp);
    if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
      throw new BadRequestException('Bad upload link');
    }
    if (!Buffer.isBuffer(body) || body.length !== size) throw new BadRequestException('The file size does not match');

    const path = join(this.localDir, key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, body);
    return { key, url: this.publicUrl(key) };
  }

  private sign(key: string, contentType: string, size: number, exp: number) {
    return createHmac('sha256', this.secret).update(`${key}|${contentType}|${size}|${exp}`).digest('hex');
  }
}
