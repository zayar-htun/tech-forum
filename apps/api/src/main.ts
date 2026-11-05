import 'dotenv/config';
import 'reflect-metadata';
import { BadRequestException, ValidationError, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { mkdirSync } from 'fs';
import { join } from 'path';
import { AppModule } from './app.module';
import { ALLOWED_MEDIA } from './storage/media-rules';

async function bootstrap() {
  // rawBody: keeps the exact request bytes, needed to check Stripe webhook signatures
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });

  app.setGlobalPrefix('api');
  // Allow 50,000-character code posts plus JSON escaping and block metadata.
  app.useBodyParser('json', { limit: '1mb' });
  // Behind Nginx / a load balancer: needed so rate limits see the real visitor IP.
  if (process.env.TRUST_PROXY === 'true') app.getHttpAdapter().getInstance().set('trust proxy', 1);
  // Local development uploads: accept raw image/video bodies and serve the files at /uploads/…
  if (process.env.STORAGE_DRIVER !== 's3') {
    app.useBodyParser('raw', { type: Object.keys(ALLOWED_MEDIA), limit: '110mb' });
    const dir = join(process.cwd(), 'uploads');
    mkdirSync(dir, { recursive: true });
    app.useStaticAssets(dir, { prefix: '/uploads/', maxAge: '7d' });
  }

  // Websites allowed to call this API: the forum, and the Ads Manager app.
  const origins = [process.env.WEB_ORIGIN ?? 'http://localhost:3000', process.env.ADS_ORIGIN ?? 'http://localhost:3001'];
  app.enableCors({ origin: origins.map((o) => o.replace(/\/$/, '')) });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      // plain messages, also for nested fields (no "ad." in front)
      exceptionFactory: (errors) => new BadRequestException(messages(errors)),
    }),
  );

  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port);
  console.log(`API running on http://localhost:${port}/api`);
}
/** All validation messages, including those of nested objects */
function messages(errors: ValidationError[]): string[] {
  return errors.flatMap((e) => [...Object.values(e.constraints ?? {}), ...messages(e.children ?? [])]);
}

bootstrap();
