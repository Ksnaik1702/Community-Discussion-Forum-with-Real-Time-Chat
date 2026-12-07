import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';
import { PrismaService } from '../prisma/prisma.service';
import { extractMentions } from '../common/utils/moderation.util';

@Injectable()
export class NotifyService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotifyService.name);
  private pub: Redis | null = null;

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit() {
    if (process.env.SKIP_REDIS_CONNECT === 'true') return;
    try {
      const url = process.env.REDIS_URL || 'redis://localhost:6379';
      this.pub = new Redis(url, { maxRetriesPerRequest: 1, lazyConnect: true });
      this.pub.on('error', () => {
        // suppress noisy reconnect logs when redis is offline
      });
      await this.pub.connect().catch(() => {
        this.logger.warn('Redis unavailable for notification pub/sub');
        this.pub?.disconnect();
        this.pub = null;
      });
    } catch {
      this.pub = null;
    }
  }

  async onModuleDestroy() {
    if (this.pub) {
      await this.pub.quit().catch(() => undefined);
    }
  }

  async createNotification(userId: string, kind: string, payload: Record<string, any>) {
    const notification = await this.prisma.notification.create({
      data: { userId, kind, payload },
    });

    if (this.pub) {
      await this.pub
        .publish('notify:push', JSON.stringify({ userId, notification }))
        .catch(() => undefined);
    }
    return notification;
  }

  async notifyMentions(
    text: string,
    actor: { id: string; username: string },
    context: { postId?: string; commentId?: string; roomId?: string; preview?: string },
  ) {
    const usernames = extractMentions(text);
    if (usernames.length === 0) return;

    const users = await this.prisma.user.findMany({
      where: { username: { in: usernames }, id: { not: actor.id }, isBanned: false },
      select: { id: true, username: true },
    });

    for (const target of users) {
      await this.createNotification(target.id, 'mention', {
        byUserId: actor.id,
        byUsername: actor.username,
        ...context,
      });
    }
  }

  async listForUser(userId: string) {
    return this.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 40,
    });
  }

  async markSeen(userId: string, id?: string) {
    if (id) {
      await this.prisma.notification.updateMany({
        where: { id, userId },
        data: { seen: true },
      });
      return { ok: true };
    }
    await this.prisma.notification.updateMany({
      where: { userId, seen: false },
      data: { seen: true },
    });
    return { ok: true };
  }

  async dispatchWebhookEvent(event: string, data: Record<string, any>) {
    const hooks = await this.prisma.webhook.findMany({
      where: { active: true, events: { has: event } },
    });
    for (const hook of hooks) {
      fetch(hook.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(hook.secret ? { 'X-Webhook-Secret': hook.secret } : {}),
        },
        body: JSON.stringify({ event, timestamp: new Date().toISOString(), data }),
      }).catch((err) => {
        this.logger.warn(`Webhook delivery failed (${hook.url}): ${(err as Error).message}`);
      });
    }
  }
}
