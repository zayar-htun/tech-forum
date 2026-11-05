import { Injectable, Logger, OnApplicationShutdown, OnApplicationBootstrap } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { billingMode } from './plans.service';
import { SubscriptionsService } from './subscriptions.service';

/** Any fixed number: the Postgres lock id for "billing job running" */
const LOCK_ID = 7_340_001;

/**
 * Runs renewals, retries and plan endings every BILLING_JOB_MINUTES (default 15).
 * A Postgres advisory lock makes sure only ONE API server runs it at a time,
 * so a card is never charged twice even with several servers.
 */
@Injectable()
export class RenewalJob implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('RenewalJob');
  private timer: ReturnType<typeof setInterval> | null = null;
  private running = false;

  constructor(
    private prisma: PrismaService,
    private subscriptions: SubscriptionsService,
  ) {}

  onApplicationBootstrap() {
    if (billingMode() !== 'plans' || process.env.BILLING_JOB === 'off') return;
    const minutes = Math.max(1, Number(process.env.BILLING_JOB_MINUTES ?? 15));
    this.timer = setInterval(() => void this.run(), minutes * 60_000);
    setTimeout(() => void this.run(), 30_000); // first run shortly after start
    this.logger.log(`Billing job runs every ${minutes} minutes`);
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Also called by admins: POST /api/admin/billing/run */
  async run() {
    if (this.running) return { skipped: 'already running' };
    this.running = true;
    try {
      // one transaction-scoped lock: released automatically when this finishes
      return await this.prisma.$transaction(
        async (tx) => {
          const [{ locked }] = await tx.$queryRaw<{ locked: boolean }[]>`SELECT pg_try_advisory_xact_lock(${LOCK_ID}) AS locked`;
          if (!locked) return { skipped: 'another server is running it' };
          return this.subscriptions.runDue();
        },
        { timeout: 10 * 60_000 },
      );
    } catch (e) {
      this.logger.error(`Billing job failed: ${(e as Error).message}`);
      return { error: (e as Error).message };
    } finally {
      this.running = false;
    }
  }
}
