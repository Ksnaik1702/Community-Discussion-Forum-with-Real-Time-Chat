import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { AuthModule } from '../auth/auth.module';
import { JobsService } from '../jobs/jobs.service';
import { NotifyService } from '../notify/notify.service';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { SearchService } from '../search/search.service';
import { PostsModule } from './posts.module';

describe('PostsController (HTTP + Validation)', () => {
  let app: INestApplication;

  const mockPosts = [
    {
      id: 'post_1',
      title: 'Realtime Architecture Guide',
      contentMd: 'Using Socket.IO + Redis',
      score: 5,
      isPinned: false,
      isRemoved: false,
      createdAt: new Date().toISOString(),
      author: { id: 'u1', username: 'alice', name: 'Alice', avatarUrl: null, role: 'MEMBER' },
      category: { id: 'cat1', name: 'Engineering', slug: 'engineering' },
      tags: [{ id: 't1', name: 'realtime', slug: 'realtime' }],
      _count: { comments: 2 },
    },
  ];

  const mockPrisma = {
    post: {
      findMany: jest.fn().mockResolvedValue(mockPosts),
      count: jest.fn().mockResolvedValue(1),
      findFirst: jest.fn().mockResolvedValue({ ...mockPosts[0], comments: [] }),
    },
    user: {
      findUnique: jest.fn().mockResolvedValue({
        id: 'u1',
        email: 'alice@community.dev',
        username: 'alice',
        role: 'MEMBER',
        isBanned: false,
      }),
    },
  };

  beforeAll(async () => {
    process.env.SKIP_DB_CONNECT = 'true';
    process.env.SKIP_REDIS_CONNECT = 'true';
    process.env.SKIP_MEILI_INIT = 'true';

    const moduleRef = await Test.createTestingModule({
      imports: [PrismaModule, AuthModule, PostsModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrisma)
      .useMocker((token) => {
        if (token === SearchService) {
          return { indexPost: jest.fn(), removePost: jest.fn(), searchPosts: jest.fn() };
        }
        if (token === NotifyService) {
          return {
            notifyMentions: jest.fn(),
            dispatchWebhookEvent: jest.fn(),
            createNotification: jest.fn(),
          };
        }
        if (token === JobsService) {
          return { enqueueModTriage: jest.fn() };
        }
      })
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  it('GET /posts returns paginated forum posts', async () => {
    const res = await request(app.getHttpServer()).get('/posts').expect(200);
    expect(res.body.total).toBe(1);
    expect(res.body.items[0].title).toBe('Realtime Architecture Guide');
  });

  it('POST /posts rejects unauthenticated requests', async () => {
    await request(app.getHttpServer())
      .post('/posts')
      .send({ title: 'Test', contentMd: 'Body', categoryId: 'cat1' })
      .expect(401);
  });
});
