import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { MeiliSearch } from 'meilisearch';
import { PrismaService } from '../prisma/prisma.service';

export interface SearchablePost {
  id: string;
  title: string;
  contentMd: string;
  categoryName: string;
  categorySlug: string;
  tags: string[];
  authorUsername: string;
  score: number;
  createdAt: string;
}

@Injectable()
export class SearchService implements OnModuleInit {
  private readonly logger = new Logger(SearchService.name);
  private client: MeiliSearch | null = null;
  private ready = false;

  constructor(private readonly prisma: PrismaService) {
    const host = process.env.MEILI_HOST || 'http://localhost:7700';
    const apiKey = process.env.MEILI_MASTER_KEY;
    try {
      this.client = new MeiliSearch({ host, apiKey });
    } catch {
      this.client = null;
    }
  }

  async onModuleInit() {
    if (!this.client || process.env.SKIP_MEILI_INIT === 'true') return;
    try {
      await this.client.health();
      const index = this.client.index('posts');
      await index.updateSearchableAttributes(['title', 'contentMd', 'tags', 'categoryName', 'authorUsername']);
      await index.updateFilterableAttributes(['categorySlug', 'tags']);
      this.ready = true;
    } catch {
      this.logger.warn('Meilisearch not reachable; falling back to PostgreSQL search');
      this.ready = false;
    }
  }

  async indexPost(post: SearchablePost) {
    if (!this.client || !this.ready) return;
    try {
      await this.client.index('posts').addDocuments([post]);
    } catch (err) {
      this.logger.warn(`Failed to index post ${post.id}: ${(err as Error).message}`);
    }
  }

  async removePost(postId: string) {
    if (!this.client || !this.ready) return;
    try {
      await this.client.index('posts').deleteDocument(postId);
    } catch {
      // ignore
    }
  }

  async searchPosts(q: string, tag?: string, limit = 25) {
    const query = (q || '').trim();
    if (this.client && this.ready && query.length > 0) {
      try {
        const filter = tag ? [`tags = "${tag}"`] : undefined;
        const result = await this.client.index('posts').search(query, { limit, filter });
        return {
          engine: 'meilisearch',
          hits: result.hits,
          estimatedTotalHits: result.estimatedTotalHits ?? result.hits.length,
        };
      } catch {
        // Fallback to DB below
      }
    }

    const posts = await this.prisma.post.findMany({
      where: {
        isRemoved: false,
        ...(tag ? { tags: { some: { slug: tag } } } : {}),
        ...(query
          ? {
              OR: [
                { title: { contains: query, mode: 'insensitive' } },
                { contentMd: { contains: query, mode: 'insensitive' } },
                { tags: { some: { name: { contains: query, mode: 'insensitive' } } } },
              ],
            }
          : {}),
      },
      include: {
        author: { select: { id: true, username: true, name: true, avatarUrl: true } },
        category: true,
        tags: true,
        _count: { select: { comments: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    return {
      engine: 'postgres-fallback',
      hits: posts.map((p) => ({
        id: p.id,
        title: p.title,
        contentMd: p.contentMd,
        categoryName: p.category.name,
        categorySlug: p.category.slug,
        tags: p.tags.map((t) => t.name),
        authorUsername: p.author.username,
        score: p.score,
        commentCount: p._count.comments,
        createdAt: p.createdAt.toISOString(),
      })),
      estimatedTotalHits: posts.length,
    };
  }
}
