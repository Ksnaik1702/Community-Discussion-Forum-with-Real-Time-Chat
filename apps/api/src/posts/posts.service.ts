import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { VoteType } from '@prisma/client';
import { evaluateToxicity } from '../common/utils/moderation.util';
import { JobsService } from '../jobs/jobs.service';
import { NotifyService } from '../notify/notify.service';
import { PrismaService } from '../prisma/prisma.service';
import { SearchService } from '../search/search.service';
import { CreatePostDto, UpdatePostDto } from './dto/posts.dto';

function toSlug(name: string) {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

@Injectable()
export class PostsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly searchSvc: SearchService,
    private readonly notifySvc: NotifyService,
    private readonly jobsSvc: JobsService,
  ) {}

  async list(params: {
    skip: number;
    take: number;
    tag?: string;
    category?: string;
    sort?: 'latest' | 'top';
    userId?: string;
  }) {
    const { skip, take, tag, category, sort = 'latest', userId } = params;
    const where: any = { isRemoved: false };
    if (tag) {
      where.tags = { some: { slug: tag } };
    }
    if (category) {
      where.category = { slug: category };
    }

    const [items, total] = await Promise.all([
      this.prisma.post.findMany({
        where,
        skip,
        take,
        orderBy:
          sort === 'top'
            ? [{ isPinned: 'desc' }, { score: 'desc' }, { createdAt: 'desc' }]
            : [{ isPinned: 'desc' }, { createdAt: 'desc' }],
        include: {
          author: {
            select: { id: true, username: true, name: true, avatarUrl: true, role: true },
          },
          category: true,
          tags: true,
          _count: { select: { comments: true } },
          ...(userId
            ? {
                votes: { where: { userId }, select: { type: true } },
                bookmarks: { where: { userId }, select: { id: true } },
              }
            : {}),
        },
      }),
      this.prisma.post.count({ where }),
    ]);

    return {
      items: items.map((p: any) => ({
        ...p,
        myVote: p.votes?.[0]?.type ?? null,
        isBookmarked: Boolean(p.bookmarks?.length),
        votes: undefined,
        bookmarks: undefined,
      })),
      total,
      page: Math.floor(skip / take) + 1,
      pageSize: take,
    };
  }

  async getById(id: string, userId?: string) {
    const post: any = await this.prisma.post.findFirst({
      where: { id, isRemoved: false },
      include: {
        author: { select: { id: true, username: true, name: true, avatarUrl: true, role: true } },
        category: true,
        tags: true,
        comments: {
          where: { isRemoved: false },
          orderBy: { createdAt: 'asc' },
          include: {
            author: {
              select: { id: true, username: true, name: true, avatarUrl: true, role: true },
            },
            ...(userId ? { votes: { where: { userId }, select: { type: true } } } : {}),
          },
        },
        ...(userId
          ? {
              votes: { where: { userId }, select: { type: true } },
              bookmarks: { where: { userId }, select: { id: true } },
            }
          : {}),
      },
    });

    if (!post) throw new NotFoundException('Post not found');

    return {
      ...post,
      myVote: post.votes?.[0]?.type ?? null,
      isBookmarked: Boolean(post.bookmarks?.length),
      votes: undefined,
      bookmarks: undefined,
      comments: post.comments.map((c: any) => ({
        ...c,
        myVote: c.votes?.[0]?.type ?? null,
        votes: undefined,
      })),
    };
  }

  async create(authorId: string, username: string, dto: CreatePostDto) {
    const tagConnectIds = [...(dto.tagIds || [])];
    if (dto.tagNames?.length) {
      for (const raw of dto.tagNames) {
        const clean = raw.trim();
        if (!clean) continue;
        const slug = toSlug(clean);
        if (!slug) continue;
        const tag = await this.prisma.tag.upsert({
          where: { slug },
          update: {},
          create: { name: clean, slug },
        });
        tagConnectIds.push(tag.id);
      }
    }

    const post = await this.prisma.post.create({
      data: {
        authorId,
        categoryId: dto.categoryId,
        title: dto.title.trim(),
        contentMd: dto.contentMd,
        attachmentUrl: dto.attachmentUrl,
        ...(tagConnectIds.length
          ? { tags: { connect: Array.from(new Set(tagConnectIds)).map((id) => ({ id })) } }
          : {}),
      },
      include: {
        author: { select: { id: true, username: true, name: true, avatarUrl: true, role: true } },
        category: true,
        tags: true,
        _count: { select: { comments: true } },
      },
    });

    await this.searchSvc.indexPost({
      id: post.id,
      title: post.title,
      contentMd: post.contentMd,
      categoryName: post.category.name,
      categorySlug: post.category.slug,
      tags: post.tags.map((t) => t.name),
      authorUsername: post.author.username,
      score: post.score,
      createdAt: post.createdAt.toISOString(),
    });

    await this.notifySvc.notifyMentions(dto.contentMd, { id: authorId, username }, {
      postId: post.id,
      preview: post.title,
    });

    const tox = evaluateToxicity(`${dto.title}\n${dto.contentMd}`);
    if (tox.flagged) {
      const flag = await this.prisma.flag.create({
        data: {
          targetPostId: post.id,
          reporterId: authorId,
          reason: `Auto-flagged by toxicity filter: ${tox.reasons.join('; ')}`,
          toxicityScore: tox.score,
        },
      });
      await this.jobsSvc.enqueueModTriage(flag.id, flag.reason, tox.score);
    }

    await this.notifySvc.dispatchWebhookEvent('post.created', {
      id: post.id,
      title: post.title,
      author: post.author.username,
      category: post.category.slug,
    });

    return post;
  }

  async update(postId: string, userId: string, role: string, dto: UpdatePostDto) {
    const post = await this.prisma.post.findUnique({ where: { id: postId } });
    if (!post || post.isRemoved) throw new NotFoundException('Post not found');
    if (post.authorId !== userId && role === 'MEMBER') {
      throw new ForbiddenException('You can only edit your own posts');
    }

    const updated = await this.prisma.post.update({
      where: { id: postId },
      data: dto,
      include: {
        author: { select: { id: true, username: true, name: true, avatarUrl: true, role: true } },
        category: true,
        tags: true,
      },
    });

    await this.searchSvc.indexPost({
      id: updated.id,
      title: updated.title,
      contentMd: updated.contentMd,
      categoryName: updated.category.name,
      categorySlug: updated.category.slug,
      tags: updated.tags.map((t) => t.name),
      authorUsername: updated.author.username,
      score: updated.score,
      createdAt: updated.createdAt.toISOString(),
    });

    return updated;
  }

  async remove(postId: string, userId: string, role: string) {
    const post = await this.prisma.post.findUnique({ where: { id: postId } });
    if (!post) throw new NotFoundException('Post not found');
    if (post.authorId !== userId && role === 'MEMBER') {
      throw new ForbiddenException('You can only delete your own posts');
    }

    await this.prisma.post.update({
      where: { id: postId },
      data: { isRemoved: true },
    });
    await this.searchSvc.removePost(postId);
    return { ok: true };
  }

  async vote(userId: string, postId: string, type: VoteType) {
    const post = await this.prisma.post.findFirst({ where: { id: postId, isRemoved: false } });
    if (!post) throw new NotFoundException('Post not found');

    const existing = await this.prisma.vote.findUnique({
      where: { userId_postId: { userId, postId } },
    });

    let delta = 0;
    let myVote: VoteType | null = type;

    if (!existing) {
      await this.prisma.vote.create({ data: { userId, postId, type } });
      delta = type === 'UP' ? 1 : -1;
    } else if (existing.type === type) {
      await this.prisma.vote.delete({ where: { id: existing.id } });
      delta = type === 'UP' ? -1 : 1;
      myVote = null;
    } else {
      await this.prisma.vote.update({ where: { id: existing.id }, data: { type } });
      delta = type === 'UP' ? 2 : -2;
    }

    const updated = await this.prisma.post.update({
      where: { id: postId },
      data: { score: { increment: delta } },
      select: { id: true, score: true },
    });

    return { ...updated, myVote };
  }

  async toggleBookmark(userId: string, postId: string) {
    const existing = await this.prisma.bookmark.findUnique({
      where: { userId_postId: { userId, postId } },
    });

    if (existing) {
      await this.prisma.bookmark.delete({ where: { id: existing.id } });
      return { bookmarked: false };
    }

    await this.prisma.bookmark.create({ data: { userId, postId } });
    return { bookmarked: true };
  }
}
