import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import Redis from 'ioredis';
import { NotifyService } from '../notify/notify.service';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class JobsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(JobsService.name);
  private digestQueue: Queue | null = null;
  private digestWorker: Worker | null = null;
  private modQueue: Queue | null = null;
  private modWorker: Worker | null = null;
  private connection: Redis | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifySvc: NotifyService,
  ) {}

  async onModuleInit() {
    if (process.env.SKIP_REDIS_CONNECT === 'true') return;
    const host = process.env.REDIS_HOST || 'localhost';
    const port = Number(process.env.REDIS_PORT || 6379);

    try {
      const probe = new Redis({ host, port, maxRetriesPerRequest: 1, lazyConnect: true });
      probe.on('error', () => {});
      await probe.connect();
      await probe.ping();
      await probe.quit();
    } catch {
      this.logger.warn('Redis unavailable; BullMQ background queues disabled');
      return;
    }

    const conn = { host, port, maxRetriesPerRequest: null as null };
    this.digestQueue = new Queue('digest', { connection: conn });
    this.modQueue = new Queue('mod-triage', { connection: conn });

    this.digestWorker = new Worker(
      'digest',
      async () => {
        return this.runDailyDigest();
      },
      { connection: conn },
    );

    this.modWorker = new Worker(
      'mod-triage',
      async (job) => {
        this.logger.log(`Processed moderation triage job ${job.id}: ${JSON.stringify(job.data)}`);
      },
      { connection: conn },
    );

    // Schedule daily 9am digest
    await this.digestQueue
      .add('daily', {}, { repeat: { pattern: '0 9 * * *' }, jobId: 'daily-digest-cron' })
      .catch(() => undefined);
  }

  async onModuleDestroy() {
    await this.digestWorker?.close().catch(() => undefined);
    await this.modWorker?.close().catch(() => undefined);
    await this.digestQueue?.close().catch(() => undefined);
    await this.modQueue?.close().catch(() => undefined);
    await this.connection?.quit().catch(() => undefined);
  }

  async enqueueModTriage(flagId: string, reason: string, toxicityScore?: number) {
    if (!this.modQueue) return;
    await this.modQueue.add('triage', { flagId, reason, toxicityScore }).catch(() => undefined);
  }

  async runDailyDigest() {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const topPosts = await this.prisma.post.findMany({
      where: { isRemoved: false, createdAt: { gte: since } },
      orderBy: { score: 'desc' },
      take: 5,
      select: { id: true, title: true, score: true },
    });

    if (topPosts.length === 0) return { sent: 0 };

    const users = await this.prisma.user.findMany({
      where: { isBanned: false },
      select: { id: true },
      take: 500,
    });

    for (const u of users) {
      await this.notifySvc.createNotification(u.id, 'digest', {
        title: 'Daily Community Digest',
        topPosts,
      });
    }
    return { sent: users.length, topPostsCount: topPosts.length };
  }
}
