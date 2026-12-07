'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Hash, Paperclip, Send, UserCheck, Users } from 'lucide-react';
import { io, Socket } from 'socket.io-client';
import { apiFetch, resolveFileUrl, WS_BASE } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

interface ChatRoom {
  id: string;
  kind: 'CHANNEL' | 'DM';
  name?: string | null;
  slug?: string | null;
  description?: string | null;
  members?: { user: { id: string; username: string; name?: string | null } }[];
}

interface ChatMessage {
  id: string;
  roomId: string;
  authorId: string;
  type: 'TEXT' | 'IMAGE' | 'FILE';
  text?: string | null;
  fileUrl?: string | null;
  createdAt: string;
  author?: { id: string; username: string; name?: string | null; role?: string };
}

interface DirectoryUser {
  id: string;
  username: string;
  name?: string | null;
  role: string;
}

export default function ChatPage() {
  const { user, token } = useAuth();
  const socketRef = useRef<Socket | null>(null);
  const typingTimerRef = useRef<NodeJS.Timeout | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const [channels, setChannels] = useState<ChatRoom[]>([]);
  const [dms, setDms] = useState<ChatRoom[]>([]);
  const [directory, setDirectory] = useState<DirectoryUser[]>([]);
  const [activeRoom, setActiveRoom] = useState<ChatRoom | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [onlineUsers, setOnlineUsers] = useState<{ id: string; username: string }[]>([]);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [text, setText] = useState('');
  const [uploading, setUploading] = useState(false);

  const loadRooms = useCallback(async () => {
    if (!token) return;
    const [roomsData, usersData] = await Promise.all([
      apiFetch<{ channels: ChatRoom[]; dms: ChatRoom[] }>('/chat/rooms', { token }),
      apiFetch<DirectoryUser[]>('/users', { token }),
    ]);
    setChannels(roomsData.channels);
    setDms(roomsData.dms);
    setDirectory(usersData);
    if (!activeRoom && roomsData.channels.length > 0) {
      setActiveRoom(roomsData.channels[0]);
    }
  }, [token, activeRoom]);

  useEffect(() => {
    loadRooms().catch(() => {});
  }, [loadRooms]);

  // Establish persistent Socket.IO connection
  useEffect(() => {
    if (!token || !user) return;
    const s = io(WS_BASE, {
      auth: { token },
      transports: ['websocket', 'polling'],
    });
    socketRef.current = s;

    s.on('presence:online', (list: { id: string; username: string }[]) => {
      setOnlineUsers(list);
    });

    s.on('message:new', (msg: ChatMessage) => {
      setMessages((prev) => {
        if (prev.some((m) => m.id === msg.id)) return prev;
        return [...prev, msg];
      });
    });

    s.on(
      'typing',
      ({
        roomId,
        username,
        isTyping,
      }: {
        roomId: string;
        username: string;
        isTyping: boolean;
      }) => {
        if (username === user.username) return;
        setTypingUsers((prev) => {
          if (isTyping) {
            return prev.includes(username) ? prev : [...prev, username];
          }
          return prev.filter((u) => u !== username);
        });
        void roomId;
      },
    );

    return () => {
      s.close();
      socketRef.current = null;
    };
  }, [token, user]);

  // Join active room & fetch message history
  useEffect(() => {
    if (!activeRoom || !token) return;
    const roomId = activeRoom.id;
    setTypingUsers([]);

    apiFetch<ChatMessage[]>(`/chat/rooms/${roomId}/messages`, { token })
      .then(setMessages)
      .catch(() => setMessages([]));

    const s = socketRef.current;
    if (s) {
      s.emit('room:join', roomId);
    }

    return () => {
      if (s) {
        s.emit('room:leave', roomId);
      }
    };
  }, [activeRoom, token]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  function handleTyping(value: string) {
    setText(value);
    const s = socketRef.current;
    if (!s || !activeRoom) return;

    s.emit('typing', { roomId: activeRoom.id, isTyping: value.length > 0 });
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      s.emit('typing', { roomId: activeRoom.id, isTyping: false });
    }, 1500);
  }

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRoom || !text.trim()) return;
    const payload = { roomId: activeRoom.id, text: text.trim() };
    setText('');

    if (socketRef.current?.connected) {
      socketRef.current.emit('typing', { roomId: activeRoom.id, isTyping: false });
      socketRef.current.emit('message:send', payload);
    } else if (token) {
      const saved = await apiFetch<ChatMessage>(`/chat/rooms/${activeRoom.id}/messages`, {
        method: 'POST',
        token,
        body: JSON.stringify({ text: payload.text }),
      });
      setMessages((prev) => [...prev, saved]);
    }
  }

  async function handleFileSend(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !token || !activeRoom) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const uploaded = await apiFetch<{ url: string; mimeType: string }>('/files/upload', {
        method: 'POST',
        token,
        body: form,
      });
      const type = uploaded.mimeType.startsWith('image/') ? 'IMAGE' : 'FILE';
      if (socketRef.current?.connected) {
        socketRef.current.emit('message:send', {
          roomId: activeRoom.id,
          fileUrl: uploaded.url,
          text: file.name,
          type,
        });
      }
    } finally {
      setUploading(false);
    }
  }

  async function startDm(targetUserId: string) {
    if (!token) return;
    const dmRoom = await apiFetch<ChatRoom>('/chat/dm', {
      method: 'POST',
      token,
      body: JSON.stringify({ targetUserId }),
    });
    setDms((prev) => (prev.some((d) => d.id === dmRoom.id) ? prev : [dmRoom, ...prev]));
    setActiveRoom(dmRoom);
  }

  function roomTitle(room: ChatRoom) {
    if (room.kind === 'CHANNEL') return `#${room.slug || room.name}`;
    const other = room.members?.find((m) => m.user.id !== user?.id)?.user;
    return other ? `@${other.username}` : 'Direct Message';
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <h1 className="text-lg font-bold">Sign in to join real-time chat</h1>
          <p className="mt-1 text-sm text-slate-500">
            Channels, Direct Messages, presence, and live typing indicators require authentication.
          </p>
          <Link
            href="/login"
            className="mt-4 inline-block rounded-lg bg-teal-600 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-700"
          >
            Sign In
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto grid h-[calc(100vh-64px)] max-w-7xl grid-cols-1 gap-4 px-4 py-4 md:grid-cols-12">
      {/* Channels & DMs Sidebar */}
      <aside className="flex flex-col gap-4 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:col-span-3">
        <div>
          <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            Channels
          </h2>
          <div className="space-y-1">
            {channels.map((ch) => (
              <button
                key={ch.id}
                type="button"
                onClick={() => setActiveRoom(ch)}
                className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium transition ${
                  activeRoom?.id === ch.id
                    ? 'bg-teal-50 text-teal-700'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Hash className="h-4 w-4 shrink-0" />
                <span className="truncate">{ch.slug || ch.name}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            Direct Messages
          </h2>
          <div className="space-y-1">
            {dms.map((dm) => (
              <button
                key={dm.id}
                type="button"
                onClick={() => setActiveRoom(dm)}
                className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-medium transition ${
                  activeRoom?.id === dm.id
                    ? 'bg-teal-50 text-teal-700'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                <span className="truncate">{roomTitle(dm)}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <h2 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
            <Users className="h-3.5 w-3.5" /> Start DM
          </h2>
          <div className="space-y-1">
            {directory
              .filter((u) => u.id !== user.id)
              .map((u) => {
                const isOnline = onlineUsers.some((o) => o.id === u.id);
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => startDm(u.id)}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          isOnline ? 'bg-emerald-500' : 'bg-slate-300'
                        }`}
                      />
                      @{u.username}
                    </span>
                    <span className="text-[10px] text-slate-400">Message</span>
                  </button>
                );
              })}
          </div>
        </div>
      </aside>

      {/* Active Chat Panel */}
      <section className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:col-span-7">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div>
            <h1 className="text-base font-bold text-slate-900">
              {activeRoom ? roomTitle(activeRoom) : 'Select a channel'}
            </h1>
            {activeRoom?.description && (
              <p className="text-xs text-slate-500">{activeRoom.description}</p>
            )}
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">
            <UserCheck className="h-3.5 w-3.5" /> {onlineUsers.length} online
          </span>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {messages
            .filter((m) => !activeRoom || m.roomId === activeRoom.id)
            .map((m) => (
              <div key={m.id} className="flex flex-col">
                <div className="flex items-baseline gap-2">
                  <span className="text-xs font-bold text-slate-900">
                    @{m.author?.username || m.authorId}
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {new Date(m.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                {m.text && <p className="mt-0.5 text-sm text-slate-700">{m.text}</p>}
                {m.fileUrl && (
                  <a
                    href={resolveFileUrl(m.fileUrl)}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-block text-xs font-semibold text-teal-600 underline"
                  >
                    Open attachment
                  </a>
                )}
              </div>
            ))}
          <div ref={messagesEndRef} />
        </div>

        <div className="border-t border-slate-200 p-3">
          {typingUsers.length > 0 && (
            <div className="mb-1.5 text-xs italic text-slate-500">
              {typingUsers.join(', ')} {typingUsers.length === 1 ? 'is' : 'are'} typing...
            </div>
          )}

          <form onSubmit={sendMessage} className="flex items-center gap-2">
            <label
              title="Attach file"
              className="cursor-pointer rounded-lg border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 hover:text-teal-600"
            >
              <Paperclip className="h-4 w-4" />
              <input
                type="file"
                className="hidden"
                disabled={uploading}
                onChange={handleFileSend}
              />
            </label>
            <input
              type="text"
              value={text}
              onChange={(e) => handleTyping(e.target.value)}
              placeholder={
                activeRoom ? `Message ${roomTitle(activeRoom)}...` : 'Select a room...'
              }
              className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
            />
            <button
              type="submit"
              disabled={!activeRoom || !text.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              Send
            </button>
          </form>
        </div>
      </section>

      {/* Right Presence Sidebar */}
      <aside className="hidden flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:col-span-2 md:flex">
        <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
          Online Now
        </h2>
        <div className="space-y-2">
          {onlineUsers.map((u) => (
            <div key={u.id} className="flex items-center gap-2 text-xs font-medium text-slate-700">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              <span className="truncate">@{u.username}</span>
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}
