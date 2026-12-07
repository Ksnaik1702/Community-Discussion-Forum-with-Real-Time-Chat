'use client';

import Link from 'next/link';
import React, { useEffect, useState } from 'react';
import { Bookmark, MessageCircle } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

export default function BookmarksPage() {
  const { user, token } = useAuth();
  const [posts, setPosts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    apiFetch<any[]>('/users/bookmarks', { token })
      .then(setPosts)
      .finally(() => setLoading(false));
  }, [token]);

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <h1 className="text-lg font-bold">Sign in to view saved discussions</h1>
          <Link
            href="/login"
            className="mt-4 inline-block rounded-lg bg-teal-600 px-5 py-2 text-sm font-semibold text-white"
          >
            Sign In
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-6">
      <h1 className="mb-4 flex items-center gap-2 text-xl font-bold text-slate-900">
        <Bookmark className="h-5 w-5 text-teal-600" /> Saved Discussions
      </h1>

      {loading ? (
        <p className="text-sm text-slate-500">Loading bookmarks...</p>
      ) : posts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          You have not bookmarked any threads yet.
        </div>
      ) : (
        <div className="space-y-3">
          {posts.map((p) => (
            <Link
              key={p.id}
              href={`/post/${p.id}`}
              className="block rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-teal-200"
            >
              <div className="text-xs text-slate-500">
                {p.category?.name} • @{p.author?.username} • {p.score} points
              </div>
              <div className="mt-1 font-bold text-slate-900">{p.title}</div>
              <div className="mt-2 inline-flex items-center gap-1 text-xs text-slate-500">
                <MessageCircle className="h-3.5 w-3.5" /> {p._count?.comments ?? 0} comments
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
