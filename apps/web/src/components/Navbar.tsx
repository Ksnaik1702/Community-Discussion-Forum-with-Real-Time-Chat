'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import React, { useState } from 'react';
import {
  Bell,
  Bookmark,
  LogOut,
  MessageSquare,
  PlusCircle,
  Search,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';

export function Navbar() {
  const { user, unreadCount, notifications, markAllSeen, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState('');
  const [showNotifs, setShowNotifs] = useState(false);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) {
      router.push('/');
      return;
    }
    router.push(`/?q=${encodeURIComponent(q)}`);
  };

  const navLinkClass = (active: boolean) =>
    `inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
      active
        ? 'bg-slate-800 text-teal-400'
        : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800 bg-slate-900 text-slate-100 shadow-sm">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2.5 font-bold text-white">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-600 text-white shadow-sm">
              <Sparkles className="h-4 w-4" />
            </span>
            <span className="text-lg tracking-tight">PulseForum</span>
          </Link>

          <nav className="hidden items-center gap-1 md:flex">
            <Link href="/" className={navLinkClass(pathname === '/')}>
              Forum
            </Link>
            <Link href="/chat" className={navLinkClass(pathname.startsWith('/chat'))}>
              <MessageSquare className="h-4 w-4" />
              Chat
            </Link>
            <Link href="/bookmarks" className={navLinkClass(pathname.startsWith('/bookmarks'))}>
              <Bookmark className="h-4 w-4" />
              Saved
            </Link>
            {(user?.role === 'MOD' || user?.role === 'ADMIN') && (
              <Link href="/moderation" className={navLinkClass(pathname.startsWith('/moderation'))}>
                <ShieldAlert className="h-4 w-4" />
                Moderation
              </Link>
            )}
          </nav>
        </div>

        <form onSubmit={handleSearch} className="hidden max-w-sm flex-1 sm:block">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search discussions, tags..."
              className="w-full rounded-lg border border-slate-700 bg-slate-800/90 py-1.5 pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-400 outline-none transition focus:border-teal-500 focus:bg-slate-800"
            />
          </div>
        </form>

        <div className="flex items-center gap-2.5">
          <Link
            href="/new"
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 text-sm font-medium text-white shadow-sm transition hover:bg-teal-500"
          >
            <PlusCircle className="h-4 w-4" />
            <span className="hidden sm:inline">New Post</span>
          </Link>

          {user ? (
            <>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowNotifs((v) => !v)}
                  aria-label="Notifications"
                  className="relative rounded-lg border border-slate-700 bg-slate-800 p-2 text-slate-300 transition hover:bg-slate-700 hover:text-white"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {showNotifs && (
                  <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 bg-white p-3 text-slate-900 shadow-xl">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="text-sm font-semibold">Notifications</span>
                      <button
                        type="button"
                        onClick={() => markAllSeen()}
                        className="text-xs font-medium text-teal-700 hover:underline"
                      >
                        Mark all read
                      </button>
                    </div>
                    <div className="max-h-72 space-y-2 overflow-y-auto">
                      {notifications.length === 0 ? (
                        <p className="py-4 text-center text-xs text-slate-500">No notifications yet</p>
                      ) : (
                        notifications.map((n) => (
                          <div
                            key={n.id}
                            className={`rounded-lg p-2 text-xs ${
                              n.seen ? 'bg-slate-50 text-slate-600' : 'bg-teal-50 text-slate-900'
                            }`}
                          >
                            <div className="font-semibold capitalize">{n.kind}</div>
                            <div className="mt-0.5 line-clamp-2">
                              {n.payload?.byUsername ? `@${n.payload.byUsername}: ` : ''}
                              {n.payload?.preview || n.payload?.title || n.payload?.message || 'Activity update'}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1">
                <span className="text-xs font-semibold text-slate-100">@{user.username}</span>
                <span className="rounded bg-teal-900/70 px-1.5 py-0.5 text-[10px] font-bold text-teal-300">
                  {user.role}
                </span>
                <button
                  type="button"
                  onClick={logout}
                  title="Sign out"
                  className="ml-1 text-slate-400 hover:text-rose-400"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            </>
          ) : (
            <Link
              href="/login"
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-sm font-medium text-slate-100 transition hover:bg-slate-700"
            >
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
