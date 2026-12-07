'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import React, { Suspense, useCallback, useEffect, useState } from 'react';
import {
  ArrowBigDown,
  ArrowBigUp,
  Bookmark,
  Flame,
  MessageCircle,
  Pin,
  Sparkles,
  Tag as TagIcon,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

interface Category {
  id: string;
  name: string;
  slug: string;
  desc?: string;
  _count?: { posts: number };
}

interface Tag {
  id: string;
  name: string;
  slug: string;
}

interface PostSummary {
  id: string;
  title: string;
  contentMd: string;
  score: number;
  isPinned: boolean;
  createdAt: string;
  myVote?: 'UP' | 'DOWN' | null;
  isBookmarked?: boolean;
  author: { id: string; username: string; name?: string; role: string };
  category: { id: string; name: string; slug: string };
  tags: Tag[];
  _count?: { comments: number };
}

function ForumFeedInner() {
  const { user, token } = useAuth();
  const searchParams = useSearchParams();
  const searchQuery = searchParams.get('q') || '';

  const [posts, setPosts] = useState<PostSummary[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [selectedTag, setSelectedTag] = useState<string>('');
  const [sort, setSort] = useState<'latest' | 'top'>('latest');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadMeta = useCallback(async () => {
    try {
      const [cats, tgs] = await Promise.all([
        apiFetch<Category[]>('/categories'),
        apiFetch<Tag[]>('/tags'),
      ]);
      setCategories(cats);
      setTags(tgs);
    } catch {
      // ignore if API not started yet
    }
  }, []);

  const loadPosts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (searchQuery) {
        const res = await apiFetch<{ hits: any[] }>(
          `/search/posts?q=${encodeURIComponent(searchQuery)}`,
          { token },
        );
        const mapped: PostSummary[] = (res.hits || []).map((h) => ({
          id: h.id,
          title: h.title,
          contentMd: h.contentMd || '',
          score: h.score ?? 0,
          isPinned: false,
          createdAt: h.createdAt || new Date().toISOString(),
          author: { id: '', username: h.authorUsername || 'member', role: 'MEMBER' },
          category: { id: '', name: h.categoryName || 'General', slug: h.categorySlug || 'general' },
          tags: (h.tags || []).map((t: string) => ({ id: t, name: t, slug: t.toLowerCase() })),
          _count: { comments: h.commentCount ?? 0 },
        }));
        setPosts(mapped);
      } else {
        const qs = new URLSearchParams({ sort });
        if (selectedCategory) qs.set('category', selectedCategory);
        if (selectedTag) qs.set('tag', selectedTag);
        const res = await apiFetch<{ items: PostSummary[] }>(`/posts?${qs.toString()}`, { token });
        setPosts(res.items || []);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [searchQuery, selectedCategory, selectedTag, sort, token]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    loadPosts();
  }, [loadPosts]);

  async function handleVote(postId: string, type: 'UP' | 'DOWN') {
    if (!user || !token) return;
    const res = await apiFetch<{ id: string; score: number; myVote: 'UP' | 'DOWN' | null }>(
      `/posts/${postId}/vote`,
      { method: 'POST', token, body: JSON.stringify({ type }) },
    );
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, score: res.score, myVote: res.myVote } : p)),
    );
  }

  async function handleBookmark(postId: string) {
    if (!user || !token) return;
    const res = await apiFetch<{ bookmarked: boolean }>(`/posts/${postId}/bookmark`, {
      method: 'POST',
      token,
    });
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, isBookmarked: res.bookmarked } : p)),
    );
  }

  return (
    <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 py-6 lg:grid-cols-12">
      {/* Left Sidebar: Categories & Tags */}
      <aside className="space-y-6 lg:col-span-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
            Categories
          </h2>
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => setSelectedCategory('')}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm font-medium transition ${
                selectedCategory === ''
                  ? 'bg-teal-50 text-teal-700'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              <span>All Discussions</span>
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.slug)}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm font-medium transition ${
                  selectedCategory === cat.slug
                    ? 'bg-teal-50 text-teal-700'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span>{cat.name}</span>
                {cat._count && (
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-500">
                    {cat._count.posts}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
            <TagIcon className="h-3.5 w-3.5" />
            Popular Tags
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {tags.map((tag) => {
              const active = selectedTag === tag.slug;
              return (
                <button
                  key={tag.id}
                  type="button"
                  onClick={() => setSelectedTag(active ? '' : tag.slug)}
                  className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                    active
                      ? 'bg-teal-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  #{tag.name}
                </button>
              );
            })}
          </div>
        </div>
      </aside>

      {/* Main Feed */}
      <section className="space-y-4 lg:col-span-9">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              {searchQuery ? `Search results for "${searchQuery}"` : 'Community Threads'}
            </h1>
            <p className="text-xs text-slate-500">
              Async long-form threads paired with{' '}
              <Link href="/chat" className="font-medium text-teal-600 hover:underline">
                live real-time chat
              </Link>
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSort('latest')}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                sort === 'latest'
                  ? 'bg-teal-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Latest
            </button>
            <button
              type="button"
              onClick={() => setSort('top')}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                sort === 'top'
                  ? 'bg-teal-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Flame className="h-3.5 w-3.5" />
              Top
            </button>
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            Could not load posts from the API ({error}). Make sure the backend is running on port 3001.
          </div>
        )}

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white p-4"
              />
            ))}
          </div>
        ) : posts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <p className="text-sm font-medium text-slate-700">No discussions found.</p>
            <Link
              href="/new"
              className="mt-3 inline-block rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700"
            >
              Start the first thread
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {posts.map((post) => (
              <article
                key={post.id}
                className="flex gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-teal-200 hover:shadow"
              >
                {/* Vote column */}
                <div className="flex flex-col items-center gap-0.5 pt-0.5">
                  <button
                    type="button"
                    disabled={!user}
                    onClick={() => handleVote(post.id, 'UP')}
                    title={user ? 'Upvote' : 'Sign in to vote'}
                    className={`rounded p-1 transition ${
                      post.myVote === 'UP'
                        ? 'bg-teal-50 text-teal-600'
                        : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                    } disabled:cursor-not-allowed`}
                  >
                    <ArrowBigUp className="h-5 w-5" />
                  </button>
                  <span className="text-xs font-bold text-slate-700">{post.score}</span>
                  <button
                    type="button"
                    disabled={!user}
                    onClick={() => handleVote(post.id, 'DOWN')}
                    title={user ? 'Downvote' : 'Sign in to vote'}
                    className={`rounded p-1 transition ${
                      post.myVote === 'DOWN'
                        ? 'bg-rose-50 text-rose-600'
                        : 'text-slate-400 hover:bg-slate-100 hover:text-slate-700'
                    } disabled:cursor-not-allowed`}
                  >
                    <ArrowBigDown className="h-5 w-5" />
                  </button>
                </div>

                {/* Content */}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    {post.isPinned && (
                      <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
                        <Pin className="h-3 w-3" /> Pinned
                      </span>
                    )}
                    <span className="rounded-md bg-teal-50 px-2 py-0.5 font-semibold text-teal-700">
                      {post.category?.name}
                    </span>
                    <span>
                      Posted by <strong className="text-slate-700">@{post.author?.username}</strong>
                    </span>
                    <span>•</span>
                    <time>{new Date(post.createdAt).toLocaleDateString()}</time>
                  </div>

                  <Link href={`/post/${post.id}`} className="mt-1.5 block">
                    <h3 className="text-base font-bold text-slate-900 hover:text-teal-600">
                      {post.title}
                    </h3>
                    <p className="mt-1 line-clamp-2 text-sm text-slate-600">
                      {post.contentMd.replace(/[#`*>\[\]]/g, '')}
                    </p>
                  </Link>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      {post.tags?.map((tag) => (
                        <button
                          key={tag.id || tag.slug}
                          type="button"
                          onClick={() => setSelectedTag(tag.slug)}
                          className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-200"
                        >
                          #{tag.name}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-3 text-xs text-slate-500">
                      <Link
                        href={`/post/${post.id}`}
                        className="inline-flex items-center gap-1 hover:text-teal-600"
                      >
                        <MessageCircle className="h-4 w-4" />
                        {post._count?.comments ?? 0} comments
                      </Link>
                      {user && (
                        <button
                          type="button"
                          onClick={() => handleBookmark(post.id)}
                          className={`inline-flex items-center gap-1 transition ${
                            post.isBookmarked
                              ? 'font-semibold text-teal-600'
                              : 'hover:text-slate-800'
                          }`}
                        >
                          <Bookmark className="h-4 w-4" />
                          {post.isBookmarked ? 'Saved' : 'Save'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-7xl p-6 text-sm text-slate-500">Loading feed...</div>}>
      <ForumFeedInner />
    </Suspense>
  );
}
