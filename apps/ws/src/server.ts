import { createAdapter } from '@socket.io/redis-adapter';
import { randomUUID } from 'crypto';
import http from 'http';
import jwt from 'jsonwebtoken';
import { createClient } from 'redis';
import { Server, Socket } from 'socket.io';

interface SocketUser {
  id: string;
  username: string;
  role: string;
  token?: string;
}

const PORT = Number(process.env.PORT || 4001);
const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
const JWT_SECRET = process.env.JWT_SECRET || 'super-secret-dev-key-change-in-production';
const API_URL = process.env.API_URL || 'http://localhost:3001';
const CORS_ORIGIN = (process.env.CORS_ORIGIN || 'http://localhost:3000')
  .split(',')
  .map((s) => s.trim());

// In-memory presence tracking (keyed by userId -> active socket count & profile)
const onlineUsers = new Map<string, { id: string; username: string; sockets: Set<string> }>();
const roomPresence = new Map<string, Set<string>>();

function getOnlineList() {
  return Array.from(onlineUsers.values()).map((u) => ({
    id: u.id,
    username: u.username,
  }));
}

async function main() {
  const server = http.createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, service: 'community-ws', online: onlineUsers.size }));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  const io = new Server(server, {
    cors: {
      origin: CORS_ORIGIN,
      credentials: true,
    },
  });

  // Attach Redis Pub/Sub adapter when Redis is available
  try {
    const pubClient = createClient({ url: REDIS_URL });
    const subClient = pubClient.duplicate();
    const notifySubClient = pubClient.duplicate();

    pubClient.on('error', () => {});
    subClient.on('error', () => {});
    notifySubClient.on('error', () => {});

    await Promise.all([pubClient.connect(), subClient.connect(), notifySubClient.connect()]);
    io.adapter(createAdapter(pubClient, subClient));

    // Bridge API notifications published to Redis onto Socket.IO user rooms
    await notifySubClient.subscribe('notify:push', (raw) => {
      try {
        const parsed = JSON.parse(raw) as { userId: string; notification: unknown };
        if (parsed.userId) {
          io.to(`notify:${parsed.userId}`).emit('notify:new', parsed.notification);
        }
      } catch {
        // ignore malformed notification event
      }
    });

    console.log(`Connected to Redis at ${REDIS_URL}`);
  } catch {
    console.warn('Redis unavailable; running Socket.IO with in-memory adapter');
  }

  // JWT authentication middleware
  io.use((socket, next) => {
    const token =
      socket.handshake.auth?.token ||
      (typeof socket.handshake.headers.authorization === 'string'
        ? socket.handshake.headers.authorization.replace(/^Bearer\s+/i, '')
        : undefined);

    if (token) {
      try {
        const decoded = jwt.verify(token, JWT_SECRET) as {
          sub: string;
          username: string;
          role: string;
        };
        (socket.data as { user: SocketUser }).user = {
          id: decoded.sub,
          username: decoded.username,
          role: decoded.role,
          token,
        };
        return next();
      } catch {
        return next(new Error('Invalid authentication token'));
      }
    }

    // Fallback for explicit dev userId handshake when testing unauthenticated demos
    const fallbackId = socket.handshake.auth?.userId;
    if (fallbackId && process.env.NODE_ENV !== 'production') {
      (socket.data as { user: SocketUser }).user = {
        id: String(fallbackId),
        username: String(socket.handshake.auth?.username || fallbackId),
        role: 'MEMBER',
      };
      return next();
    }

    return next(new Error('Authentication required'));
  });

  const registerSocketHandlers = (socket: Socket) => {
    const user = (socket.data as { user: SocketUser }).user;

    // Join personal notification channel
    socket.join(`notify:${user.id}`);

    // Track global online presence
    const entry = onlineUsers.get(user.id) || {
      id: user.id,
      username: user.username,
      sockets: new Set<string>(),
    };
    entry.sockets.add(socket.id);
    onlineUsers.set(user.id, entry);
    io.emit('presence:online', getOnlineList());

    socket.on('room:join', (roomId: string) => {
      if (!roomId) return;
      socket.join(roomId);
      const set = roomPresence.get(roomId) || new Set<string>();
      set.add(user.username);
      roomPresence.set(roomId, set);
      io.to(roomId).emit('presence:room', { roomId, users: Array.from(set) });
    });

    socket.on('room:leave', (roomId: string) => {
      if (!roomId) return;
      socket.leave(roomId);
      const set = roomPresence.get(roomId);
      if (set) {
        set.delete(user.username);
        io.to(roomId).emit('presence:room', { roomId, users: Array.from(set) });
      }
    });

    socket.on('presence:join', (roomId: string) => {
      if (!roomId) return;
      socket.join(`presence:${roomId}`);
    });

    socket.on('typing', ({ roomId, isTyping }: { roomId: string; isTyping: boolean }) => {
      if (!roomId) return;
      socket.to(roomId).emit('typing', {
        roomId,
        userId: user.id,
        username: user.username,
        isTyping: Boolean(isTyping),
      });
    });

    socket.on(
      'message:send',
      async (payload: { roomId: string; text?: string; fileUrl?: string; type?: string }) => {
        const { roomId, text, fileUrl, type } = payload || {};
        if (!roomId || (!text?.trim() && !fileUrl)) return;

        let persisted: Record<string, any> | null = null;
        if (user.token) {
          try {
            const resp = await fetch(`${API_URL}/chat/rooms/${encodeURIComponent(roomId)}/messages`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${user.token}`,
              },
              body: JSON.stringify({ text, fileUrl, type }),
            });
            if (resp.ok) {
              persisted = await resp.json();
            }
          } catch {
            // Fall back to ephemeral broadcast if API is temporarily unreachable
          }
        }

        const msg = persisted || {
          id: randomUUID(),
          roomId,
          authorId: user.id,
          type: type || (fileUrl ? 'FILE' : 'TEXT'),
          text: text?.trim(),
          fileUrl,
          createdAt: new Date().toISOString(),
          author: {
            id: user.id,
            username: user.username,
            name: user.username,
            role: user.role,
          },
        };

        io.to(roomId).emit('message:new', msg);
      },
    );

    socket.on('disconnect', () => {
      const current = onlineUsers.get(user.id);
      if (current) {
        current.sockets.delete(socket.id);
        if (current.sockets.size === 0) {
          onlineUsers.delete(user.id);
        }
      }

      for (const [roomId, set] of roomPresence.entries()) {
        if (set.has(user.username)) {
          set.delete(user.username);
          io.to(roomId).emit('presence:room', { roomId, users: Array.from(set) });
        }
      }

      io.emit('presence:online', getOnlineList());
    });
  };

  io.on('connection', registerSocketHandlers);

  server.listen(PORT, () => {
    console.log(`WebSocket gateway listening on http://localhost:${PORT}`);
  });
}

main();
