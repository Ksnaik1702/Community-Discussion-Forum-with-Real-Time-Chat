import { PrismaClient, Role, RoomType, VoteType } from '@prisma/client';
import * as bcryptModule from 'bcryptjs';

const bcrypt = (bcryptModule as any).default ?? bcryptModule;
const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash('password123', 10);

  const admin = await prisma.user.upsert({
    where: { email: 'admin@community.dev' },
    update: {},
    create: {
      email: 'admin@community.dev',
      username: 'admin',
      name: 'Aria Admin',
      password: passwordHash,
      role: Role.ADMIN,
      bio: 'Community platform administrator.',
    },
  });

  const mod = await prisma.user.upsert({
    where: { email: 'mod@community.dev' },
    update: {},
    create: {
      email: 'mod@community.dev',
      username: 'maya_mod',
      name: 'Maya Moderator',
      password: passwordHash,
      role: Role.MOD,
      bio: 'Keeping discussions constructive and helpful.',
    },
  });

  const alice = await prisma.user.upsert({
    where: { email: 'alice@community.dev' },
    update: {},
    create: {
      email: 'alice@community.dev',
      username: 'alice',
      name: 'Alice Chen',
      password: passwordHash,
      role: Role.MEMBER,
      bio: 'Full-stack engineer building distributed apps.',
    },
  });

  const bob = await prisma.user.upsert({
    where: { email: 'bob@community.dev' },
    update: {},
    create: {
      email: 'bob@community.dev',
      username: 'bob',
      name: 'Bob Rivera',
      password: passwordHash,
      role: Role.MEMBER,
      bio: 'UI designer & realtime systems enthusiast.',
    },
  });

  const [announcements, engineering, showAndTell, helpDesk] = await Promise.all([
    prisma.category.upsert({
      where: { slug: 'announcements' },
      update: {},
      create: {
        name: 'Announcements',
        slug: 'announcements',
        desc: 'Official updates, releases, and community events.',
      },
    }),
    prisma.category.upsert({
      where: { slug: 'engineering' },
      update: {},
      create: {
        name: 'Engineering',
        slug: 'engineering',
        desc: 'Architecture deep dives, APIs, databases, and realtime systems.',
      },
    }),
    prisma.category.upsert({
      where: { slug: 'show-and-tell' },
      update: {},
      create: {
        name: 'Show & Tell',
        slug: 'show-and-tell',
        desc: 'Share projects, demos, and get feedback from peers.',
      },
    }),
    prisma.category.upsert({
      where: { slug: 'help-desk' },
      update: {},
      create: {
        name: 'Help Desk',
        slug: 'help-desk',
        desc: 'Ask questions and debug tricky issues together.',
      },
    }),
  ]);

  const [tagNext, tagNest, tagRealtime, tagPrisma, tagArch] = await Promise.all(
    ['nextjs', 'nestjs', 'realtime', 'prisma', 'architecture'].map((name) =>
      prisma.tag.upsert({
        where: { slug: name },
        update: {},
        create: { name, slug: name },
      }),
    ),
  );

  async function ensurePost(data: {
    title: string;
    authorId: string;
    categoryId: string;
    contentMd: string;
    score: number;
    isPinned?: boolean;
    tagIds: string[];
  }) {
    const existing = await prisma.post.findFirst({ where: { title: data.title } });
    if (existing) return { post: existing, created: false };

    const post = await prisma.post.create({
      data: {
        title: data.title,
        authorId: data.authorId,
        categoryId: data.categoryId,
        contentMd: data.contentMd,
        score: data.score,
        isPinned: Boolean(data.isPinned),
        tags: { connect: data.tagIds.map((id) => ({ id })) },
      },
    });
    return { post, created: true };
  }

  // 1. Pinned Welcome Post
  const p1 = await ensurePost({
    title: 'Welcome to the Hybrid Community Forum + Real-Time Chat!',
    authorId: admin.id,
    categoryId: announcements.id,
    isPinned: true,
    score: 24,
    tagIds: [tagRealtime.id, tagArch.id],
    contentMd: `Welcome everyone! This platform combines **asynchronous long-form forum threads** with **real-time chat channels & DMs**.

### Highlights
- Threaded markdown discussions with \`@mentions\` and upvotes
- Instant chat via Socket.IO + Redis Pub/Sub
- Typo-tolerant search powered by Meilisearch
- Moderation queue and automated safety checks

Jump into \`#general\` in the Chat tab or introduce yourself below!`,
  });

  // 2. Alice's Redis + Socket.IO Architecture Post
  const p2 = await ensurePost({
    title: 'Scaling Socket.IO presence with Redis Pub/Sub across instances',
    authorId: alice.id,
    categoryId: engineering.id,
    score: 18,
    tagIds: [tagNest.id, tagRealtime.id, tagArch.id],
    contentMd: `When running multiple WebSocket gateway replicas behind a load balancer, in-memory room state breaks down unless you share broadcasts over Redis.

Here is how we structured ours:
1. Attach \`@socket.io/redis-adapter\` on startup
2. Track per-room presence in Redis hashes/sets
3. Separate REST/DB writes in NestJS from WS fan-out

Would love feedback from @bob and @maya_mod on edge reconnection strategies!`,
  });

  if (p2.created) {
    const c1 = await prisma.comment.create({
      data: {
        postId: p2.post.id,
        authorId: bob.id,
        score: 5,
        contentMd:
          'Great write-up @alice! Using exponential backoff with jitter on the Next.js client avoids thundering herds during deploys.',
      },
    });
    await prisma.comment.create({
      data: {
        postId: p2.post.id,
        authorId: alice.id,
        parentId: c1.id,
        score: 3,
        contentMd:
          '100% agreed — Socket.IO handles reconnection backoff out of the box if configured properly.',
      },
    });
    await prisma.flag.create({
      data: {
        targetPostId: p2.post.id,
        reporterId: bob.id,
        reason: 'Demo moderation item — verify review workflow works smoothly',
      },
    });
  }

  // 3. Alice's Show & Tell Post
  const p3 = await ensurePost({
    title: 'Show & Tell: Real-Time Typing Indicators & Presence in Next.js App Router',
    authorId: alice.id,
    categoryId: showAndTell.id,
    score: 15,
    tagIds: [tagNext.id, tagRealtime.id],
    contentMd: `Just shipped the unified chat workspace in \`/chat\`!

### What is included
- **Public Channels** (\`#general\`, \`#engineering\`, \`#random\`, \`#help-desk\`)
- **Direct Messages** with live online status indicators
- **Debounced Typing Events** so \`@alice is typing...\` clears cleanly after 1.5s
- **File & Image Attachments** backed by MinIO S3

Try opening two browser tabs to watch presence and messages sync instantaneously!`,
  });

  if (p3.created) {
    const c3a = await prisma.comment.create({
      data: {
        postId: p3.post.id,
        authorId: mod.id,
        score: 4,
        contentMd:
          'Super clean UI @alice! The online indicator sidebar makes it easy to spot who is around for quick pairing.',
      },
    });
    await prisma.comment.create({
      data: {
        postId: p3.post.id,
        authorId: alice.id,
        parentId: c3a.id,
        score: 2,
        contentMd: 'Thanks @maya_mod! Next up I want to add emoji reactions on chat bubbles.',
      },
    });
  }

  // 4. Alice's Prisma Data Modeling Deep Dive
  const p4 = await ensurePost({
    title: 'Prisma Schema Patterns for Threaded Comments & Unique Votes',
    authorId: alice.id,
    categoryId: engineering.id,
    score: 14,
    tagIds: [tagPrisma.id, tagArch.id],
    contentMd: `A small design detail that saved us lots of edge-case bugs: enforcing \`@@unique([userId, postId])\` and \`@@unique([userId, commentId])\` directly at the PostgreSQL constraint layer.

\`\`\`prisma
model Vote {
  id        String   @id @default(cuid())
  userId    String
  postId    String?
  commentId String?
  type      VoteType
  @@unique([userId, postId])
  @@unique([userId, commentId])
}
\`\`\`

That guarantees idempotent toggling (upvote -> remove vote -> switch to downvote) without race conditions.`,
  });

  if (p4.created) {
    await prisma.comment.create({
      data: {
        postId: p4.post.id,
        authorId: admin.id,
        score: 3,
        contentMd: 'Clean constraint design — also keeps aggregate score updates fast and atomic.',
      },
    });
  }

  // 5. Bob's Help Desk Question Answered by Alice
  const p5 = await ensurePost({
    title: 'Best practices for combining Express rate limiting with WebSockets?',
    authorId: bob.id,
    categoryId: helpDesk.id,
    score: 9,
    tagIds: [tagNest.id, tagRealtime.id],
    contentMd: `We already wired \`express-rate-limit\` on the REST API (\`/auth\` and global routes). What is the cleanest way to prevent chat flood spam over Socket.IO?`,
  });

  if (p5.created) {
    const c5 = await prisma.comment.create({
      data: {
        postId: p5.post.id,
        authorId: alice.id,
        score: 6,
        contentMd:
          'Great question @bob! A token-bucket counter per \`userId\` in Redis works well inside the Socket.IO \`message:send\` handler, plus running our toxicity heuristic before persisting.',
      },
    });
    await prisma.comment.create({
      data: {
        postId: p5.post.id,
        authorId: bob.id,
        parentId: c5.id,
        score: 2,
        contentMd: 'Makes total sense — reusing the same Redis cluster keeps latency under a millisecond.',
      },
    });
  }

  // 6. Moderator Guidelines Post (bookmarked by Alice)
  const p6 = await ensurePost({
    title: 'Community Guidelines, Moderation Queue & Daily Digests',
    authorId: mod.id,
    categoryId: announcements.id,
    score: 11,
    tagIds: [tagArch.id],
    contentMd: `A quick overview of how safety & digests work here:
- Anyone can report a post or comment to the **Moderation Queue** (\`/moderation\`).
- High-risk spam triggers automatic flagging via our toxicity heuristic and BullMQ triage queue.
- Every morning at **9:00 AM**, BullMQ compiles the top posts into a **Daily Community Digest** notification.`,
  });

  // Ensure Alice has votes & bookmarks for showcase
  for (const post of [p1.post, p5.post, p6.post]) {
    await prisma.vote.upsert({
      where: { userId_postId: { userId: alice.id, postId: post.id } },
      update: {},
      create: { userId: alice.id, postId: post.id, type: VoteType.UP },
    });
  }
  for (const post of [p1.post, p6.post]) {
    await prisma.bookmark.upsert({
      where: { userId_postId: { userId: alice.id, postId: post.id } },
      update: {},
      create: { userId: alice.id, postId: post.id },
    });
  }
  await prisma.bookmark.upsert({
    where: { userId_postId: { userId: bob.id, postId: p2.post.id } },
    update: {},
    create: { userId: bob.id, postId: p2.post.id },
  });

  // Ensure Alice has unread notifications for demo showcase
  const aliceNotifCount = await prisma.notification.count({ where: { userId: alice.id } });
  if (aliceNotifCount === 0) {
    await prisma.notification.createMany({
      data: [
        {
          userId: alice.id,
          kind: 'reply',
          seen: false,
          payload: {
            byUserId: bob.id,
            byUsername: 'bob',
            postId: p2.post.id,
            preview: 'Great write-up @alice! Using exponential backoff with jitter...',
          },
        },
        {
          userId: alice.id,
          kind: 'mention',
          seen: false,
          payload: {
            byUserId: mod.id,
            byUsername: 'maya_mod',
            postId: p3.post.id,
            preview: 'Super clean UI @alice! The online indicator sidebar makes it easy...',
          },
        },
      ],
    });
  }

  // Public Channels with rich starter chat messages
  const channelSeeds: {
    name: string;
    slug: string;
    description: string;
    messages: { authorId: string; text: string }[];
  }[] = [
    {
      name: 'general',
      slug: 'general',
      description: 'General community hangout & introductions',
      messages: [
        {
          authorId: admin.id,
          text: 'Welcome to #general! Feel free to test typing indicators and live presence.',
        },
        {
          authorId: alice.id,
          text: 'Hey everyone! Excited to collaborate on the new threads.',
        },
        {
          authorId: bob.id,
          text: 'Just checked out your Show & Tell post @alice — the Slate + Teal theme looks super crisp!',
        },
        {
          authorId: mod.id,
          text: 'Reminder: drop any feedback or feature ideas in #engineering or start a forum thread!',
        },
      ],
    },
    {
      name: 'engineering',
      slug: 'engineering',
      description: 'Architecture, code reviews & system design',
      messages: [
        {
          authorId: alice.id,
          text: 'Anyone benchmarked Meilisearch vs Postgres ILIKE on 50k+ threads yet?',
        },
        {
          authorId: admin.id,
          text: 'Meilisearch stays under ~8ms with typo tolerance enabled, and our Postgres fallback handles offline dev seamlessly.',
        },
        {
          authorId: alice.id,
          text: 'Love that fallback pattern — zero friction when running unit tests locally.',
        },
      ],
    },
    {
      name: 'random',
      slug: 'random',
      description: 'Off-topic banter, coffee & desk setups',
      messages: [
        {
          authorId: bob.id,
          text: 'Friday check-in: what is everyone building this weekend?',
        },
        {
          authorId: alice.id,
          text: 'Adding markdown table previews and testing WebSocket reconnects with Docker!',
        },
      ],
    },
    {
      name: 'help-desk',
      slug: 'help-desk',
      description: 'Live troubleshooting with community members',
      messages: [
        {
          authorId: mod.id,
          text: 'Need help setting up Prisma or MinIO? Ask right here or open a Help Desk post.',
        },
        {
          authorId: alice.id,
          text: 'Tip: if you upload an image in /new or /chat, it goes straight to MinIO S3!',
        },
      ],
    },
  ];

  for (const ch of channelSeeds) {
    const room = await prisma.room.upsert({
      where: { slug: ch.slug },
      update: {},
      create: {
        kind: RoomType.CHANNEL,
        name: ch.name,
        slug: ch.slug,
        description: ch.description,
      },
    });

    const msgCount = await prisma.message.count({ where: { roomId: room.id } });
    if (msgCount <= 2) {
      const existingTexts = new Set(
        (await prisma.message.findMany({ where: { roomId: room.id }, select: { text: true } })).map(
          (m) => m.text,
        ),
      );
      const toInsert = ch.messages
        .filter((m) => !existingTexts.has(m.text))
        .map((m) => ({ roomId: room.id, authorId: m.authorId, text: m.text }));
      if (toInsert.length > 0) {
        await prisma.message.createMany({ data: toInsert });
      }
    }
  }

  // Direct Messages for Alice (with Bob and Maya Mod)
  async function ensureDmWithMessages(
    otherUser: { id: string; username: string },
    messages: { authorId: string; text: string }[],
  ) {
    let dm = await prisma.room.findFirst({
      where: {
        kind: RoomType.DM,
        AND: [
          { members: { some: { userId: alice.id } } },
          { members: { some: { userId: otherUser.id } } },
        ],
      },
    });

    if (!dm) {
      dm = await prisma.room.create({
        data: {
          kind: RoomType.DM,
          members: {
            create: [{ userId: alice.id }, { userId: otherUser.id }],
          },
        },
      });
    }

    const dmMsgCount = await prisma.message.count({ where: { roomId: dm.id } });
    if (dmMsgCount === 0) {
      await prisma.message.createMany({
        data: messages.map((m) => ({
          roomId: dm!.id,
          authorId: m.authorId,
          text: m.text,
        })),
      });
    }
  }

  await ensureDmWithMessages(bob, [
    {
      authorId: bob.id,
      text: 'Hey Alice! Really liked your Redis Pub/Sub thread — want to pair on the E2E tests later?',
    },
    {
      authorId: alice.id,
      text: 'Hey Bob! Yes, definitely. Let me know once you test the DM notifications flow.',
    },
    {
      authorId: bob.id,
      text: 'Just tested it — real-time notification popped up right away!',
    },
  ]);

  await ensureDmWithMessages(mod, [
    {
      authorId: mod.id,
      text: 'Hi Alice, thanks for helping folks out in #help-desk today!',
    },
    {
      authorId: alice.id,
      text: 'Happy to help, Maya! Let me know if you want another showcase post for onboarding.',
    },
  ]);

  console.log('Seed complete! Demo accounts (password: password123):');
  console.log(' - admin@community.dev (ADMIN)');
  console.log(' - mod@community.dev (MOD)');
  console.log(' - alice@community.dev (MEMBER)');
  console.log(' - bob@community.dev (MEMBER)');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
