'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowBigDown,
  ArrowBigUp,
  ArrowLeft,
  Bookmark,
  Flag,
  MessageSquareReply,
} from 'lucide-react';
import { MarkdownContent } from '@/components/MarkdownContent';
import { apiFetch, resolveFileUrl } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

interface CommentNode {
  id: string;
  postId: string;
  contentMd: string;
  parentId?: string | null;
  score: number;
  createdAt: string;
  myVote?: 'UP' | 'DOWN' | null;
  author: { id: string; username: string; name?: string; role: string };
  children: CommentNode[];
}

interface PostDetail {
  id: string;
  title: string;
  contentMd: string;
  attachmentUrl?: string | null;
  score: number;
  createdAt: string;
  myVote?: 'UP' | 'DOWN' | null;
  isBookmarked?: boolean;
  author: { id: string; username: string; name?: string; role: string };
  category: { id: string; name: string; slug: string };
  tags: { id: string; name: string; slug: string }[];
  comments: Omit<CommentNode, 'children'>[];
}

function CommentItem({
  node,
  depth = 0,
  onReply,
  onVote,
  onFlag,
  canInteract,
}: {
  node: CommentNode;
  depth?: number;
  onReply: (parentId: string, text: string) => Promise<void>;
  onVote: (commentId: string, type: 'UP' | 'DOWN') => Promise<void>;
  onFlag: (commentId: string) => Promise<void>;
  canInteract: boolean;
}) {
  const [replying, setReplying] = useState(false);
  const [replyText, setReplyText] = useState('');

  async function submitReply(e: React.FormEvent) {
    e.preventDefault();
    if (!replyText.trim()) return;
    await onReply(node.id, replyText);
    setReplyText('');
    setReplying(false);
  }

  return (
    <div className={`${depth > 0 ? 'ml-5 border-l-2 border-slate-200 pl-4' : ''} mt-3`}>
      <div className="rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex items-center justify-between text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <strong className="text-slate-800">@{node.author.username}</strong>
            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold">
              {node.author.role}
            </span>
            <span>•</span>
            <time>{new Date(node.createdAt).toLocaleString()}</time>
          </div>
          {canInteract && (
            <button
              type="button"
              onClick={() => onFlag(node.id)}
              className="inline-flex items-center gap-1 text-slate-400 hover:text-rose-600"
            >
              <Flag className="h-3.5 w-3.5" /> Report
            </button>
          )}
        </div>

        <div className="mt-2">
          <MarkdownContent content={node.contentMd} />
        </div>

        <div className="mt-2.5 flex items-center gap-3 text-xs text-slate-500">
          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              disabled={!canInteract}
              onClick={() => onVote(node.id, 'UP')}
              className={`rounded p-0.5 ${
                node.myVote === 'UP' ? 'text-teal-600' : 'hover:text-slate-800'
              }`}
            >
              <ArrowBigUp className="h-4 w-4" />
            </button>
            <span className="font-semibold text-slate-700">{node.score}</span>
            <button
              type="button"
              disabled={!canInteract}
              onClick={() => onVote(node.id, 'DOWN')}
              className={`rounded p-0.5 ${
                node.myVote === 'DOWN' ? 'text-rose-600' : 'hover:text-slate-800'
              }`}
            >
              <ArrowBigDown className="h-4 w-4" />
            </button>
          </div>

          {canInteract && (
            <button
              type="button"
              onClick={() => setReplying((r) => !r)}
              className="inline-flex items-center gap-1 font-medium hover:text-teal-600"
            >
              <MessageSquareReply className="h-3.5 w-3.5" />
              Reply
            </button>
          )}
        </div>

        {replying && (
          <form onSubmit={submitReply} className="mt-3 flex gap-2">
            <input
              type="text"
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder={`Reply to @${node.author.username}...`}
              className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-sm outline-none focus:border-teal-600"
            />
            <button
              type="submit"
              className="rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
            >
              Reply
            </button>
          </form>
        )}
      </div>

      {node.children.map((child) => (
        <CommentItem
          key={child.id}
          node={child}
          depth={depth + 1}
          onReply={onReply}
          onVote={onVote}
          onFlag={onFlag}
          canInteract={canInteract}
        />
      ))}
    </div>
  );
}

export default function PostDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user, token } = useAuth();
  const [post, setPost] = useState<PostDetail | null>(null);
  const [commentText, setCommentText] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadPost = useCallback(async () => {
    try {
      const data = await apiFetch<PostDetail>(`/posts/${id}`, { token });
      setPost(data);
    } finally {
      setLoading(false);
    }
  }, [id, token]);

  useEffect(() => {
    loadPost();
  }, [loadPost]);

  const commentTree = useMemo(() => {
    if (!post) return [];
    const map = new Map<string, CommentNode>();
    const roots: CommentNode[] = [];
    for (const c of post.comments) {
      map.set(c.id, { ...c, children: [] });
    }
    for (const node of Array.from(map.values())) {
      if (node.parentId && map.has(node.parentId)) {
        map.get(node.parentId)!.children.push(node);
      } else {
        roots.push(node);
      }
    }
    return roots;
  }, [post]);

  async function votePost(type: 'UP' | 'DOWN') {
    if (!post || !token) return;
    const res = await apiFetch<{ score: number; myVote: 'UP' | 'DOWN' | null }>(
      `/posts/${post.id}/vote`,
      { method: 'POST', token, body: JSON.stringify({ type }) },
    );
    setPost((prev) => (prev ? { ...prev, score: res.score, myVote: res.myVote } : prev));
  }

  async function toggleBookmark() {
    if (!post || !token) return;
    const res = await apiFetch<{ bookmarked: boolean }>(`/posts/${post.id}/bookmark`, {
      method: 'POST',
      token,
    });
    setPost((prev) => (prev ? { ...prev, isBookmarked: res.bookmarked } : prev));
  }

  async function addComment(parentId: string | undefined, contentMd: string) {
    if (!post || !token || !contentMd.trim()) return;
    await apiFetch('/comments', {
      method: 'POST',
      token,
      body: JSON.stringify({ postId: post.id, contentMd, parentId }),
    });
    await loadPost();
  }

  async function voteComment(commentId: string, type: 'UP' | 'DOWN') {
    if (!token) return;
    await apiFetch(`/comments/${commentId}/vote`, {
      method: 'POST',
      token,
      body: JSON.stringify({ type }),
    });
    await loadPost();
  }

  async function flagContent(target: { postId?: string; commentId?: string }) {
    if (!token) return;
    const reason = window.prompt('Reason for reporting this content to moderators:');
    if (!reason || reason.trim().length < 3) return;
    await apiFetch('/moderation/flag', {
      method: 'POST',
      token,
      body: JSON.stringify({ ...target, reason }),
    });
    setNotice('Report submitted to the moderation queue.');
  }

  if (loading) {
    return <div className="mx-auto max-w-4xl p-6 text-sm text-slate-500">Loading thread...</div>;
  }

  if (!post) {
    return (
      <div className="mx-auto max-w-4xl p-6">
        <p className="text-sm text-slate-600">Discussion not found.</p>
        <Link href="/" className="mt-2 inline-block text-sm text-teal-600 underline">
          Back to Forum
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-6">
      <Link
        href="/"
        className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-teal-600"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Discussions
      </Link>

      {notice && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-800">
          {notice}
        </div>
      )}

      <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-teal-50 px-2 py-0.5 font-semibold text-teal-700">
              {post.category.name}
            </span>
            <span>
              by <strong className="text-slate-800">@{post.author.username}</strong>
            </span>
            <span>•</span>
            <time>{new Date(post.createdAt).toLocaleString()}</time>
          </div>

          {user && (
            <button
              type="button"
              onClick={() => flagContent({ postId: post.id })}
              className="inline-flex items-center gap-1 text-slate-400 hover:text-rose-600"
            >
              <Flag className="h-3.5 w-3.5" /> Report
            </button>
          )}
        </div>

        <h1 className="mt-3 text-2xl font-bold text-slate-900">{post.title}</h1>

        <div className="mt-4">
          <MarkdownContent content={post.contentMd} />
        </div>

        {post.attachmentUrl && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
            <a
              href={resolveFileUrl(post.attachmentUrl)}
              target="_blank"
              rel="noreferrer"
              className="text-xs font-semibold text-teal-600 underline"
            >
              View Attachment ({post.attachmentUrl})
            </a>
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap gap-1.5">
            {post.tags.map((t) => (
              <span
                key={t.id}
                className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600"
              >
                #{t.name}
              </span>
            ))}
          </div>

          <div className="flex items-center gap-3">
            <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1">
              <button
                type="button"
                disabled={!user}
                onClick={() => votePost('UP')}
                className={post.myVote === 'UP' ? 'text-teal-600' : 'text-slate-500'}
              >
                <ArrowBigUp className="h-5 w-5" />
              </button>
              <span className="text-sm font-bold">{post.score}</span>
              <button
                type="button"
                disabled={!user}
                onClick={() => votePost('DOWN')}
                className={post.myVote === 'DOWN' ? 'text-rose-600' : 'text-slate-500'}
              >
                <ArrowBigDown className="h-5 w-5" />
              </button>
            </div>

            {user && (
              <button
                type="button"
                onClick={toggleBookmark}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                  post.isBookmarked
                    ? 'border-teal-200 bg-teal-50 text-teal-700'
                    : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Bookmark className="h-4 w-4" />
                {post.isBookmarked ? 'Saved' : 'Save'}
              </button>
            )}
          </div>
        </div>
      </article>

      {/* Comment Composer */}
      <section className="mt-6">
        <h2 className="mb-3 text-base font-bold text-slate-900">
          Comments ({post.comments.length})
        </h2>

        {user ? (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await addComment(undefined, commentText);
              setCommentText('');
            }}
            className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <textarea
              rows={3}
              required
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              placeholder="Write a comment (Markdown and @mentions supported)..."
              className="w-full rounded-lg border border-slate-200 p-3 text-sm outline-none focus:border-teal-600"
            />
            <div className="mt-2 flex justify-end">
              <button
                type="submit"
                className="rounded-lg bg-teal-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-teal-700"
              >
                Post Comment
              </button>
            </div>
          </form>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
            <Link href="/login" className="font-semibold text-teal-600 underline">
              Sign in
            </Link>{' '}
            to reply or vote on this discussion.
          </div>
        )}

        <div className="mt-4">
          {commentTree.map((node) => (
            <CommentItem
              key={node.id}
              node={node}
              canInteract={Boolean(user)}
              onReply={(parentId, text) => addComment(parentId, text)}
              onVote={voteComment}
              onFlag={(commentId) => flagContent({ commentId })}
            />
          ))}
        </div>
      </section>
    </div>
  );
}
