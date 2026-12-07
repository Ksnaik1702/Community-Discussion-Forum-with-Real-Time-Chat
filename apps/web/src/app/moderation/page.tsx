'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ShieldAlert, Trash2, UserX, Webhook } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';

export default function ModerationPage() {
  const { user, token } = useAuth();
  const [queue, setQueue] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [webhooks, setWebhooks] = useState<any[]>([]);
  const [hookUrl, setHookUrl] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!token) return;
    const [q, u] = await Promise.all([
      apiFetch<any[]>('/moderation/queue', { token }),
      apiFetch<any[]>('/users', { token }),
    ]);
    setQueue(q);
    setUsers(u);
    if (user?.role === 'ADMIN') {
      const hooks = await apiFetch<any[]>('/notify/webhooks', { token }).catch(() => []);
      setWebhooks(hooks);
    }
  }, [token, user?.role]);

  useEffect(() => {
    if (user && (user.role === 'MOD' || user.role === 'ADMIN')) {
      loadData().catch(() => {});
    }
  }, [user, loadData]);

  async function resolveFlag(id: string, status: 'APPROVED' | 'REJECTED') {
    if (!token) return;
    await apiFetch(`/moderation/resolve/${id}`, {
      method: 'POST',
      token,
      body: JSON.stringify({ status }),
    });
    setStatusMsg(
      status === 'APPROVED' ? 'Flag approved and content removed.' : 'Flag dismissed.',
    );
    loadData();
  }

  async function toggleBan(targetUser: any) {
    if (!token) return;
    const endpoint = targetUser.isBanned
      ? `/moderation/unban/${targetUser.id}`
      : `/moderation/ban/${targetUser.id}`;
    await apiFetch(endpoint, { method: 'POST', token, body: JSON.stringify({}) });
    loadData();
  }

  async function addWebhook(e: React.FormEvent) {
    e.preventDefault();
    if (!token || !hookUrl.trim()) return;
    await apiFetch('/notify/webhooks', {
      method: 'POST',
      token,
      body: JSON.stringify({
        url: hookUrl.trim(),
        events: ['post.created', 'message.created'],
      }),
    });
    setHookUrl('');
    loadData();
  }

  async function runDigest() {
    if (!token) return;
    const res = await apiFetch<{ sent: number }>('/moderation/digest/run', {
      method: 'POST',
      token,
    });
    setStatusMsg(`Daily digest dispatched to ${res.sent} active member(s).`);
  }

  if (!user || (user.role !== 'MOD' && user.role !== 'ADMIN')) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 text-center">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <h1 className="text-lg font-bold text-slate-900">Moderator Access Required</h1>
          <p className="mt-1 text-sm text-slate-500">
            Sign in as a Moderator (`mod@community.dev`) or Admin (`admin@community.dev`) to review
            flags and manage safety settings.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900">
            <ShieldAlert className="h-5 w-5 text-teal-600" /> Moderation & Operations
          </h1>
          <p className="text-xs text-slate-500">
            Review flagged posts/comments, manage member access, and trigger digests.
          </p>
        </div>
        {user.role === 'ADMIN' && (
          <button
            type="button"
            onClick={runDigest}
            className="rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
          >
            Trigger Daily Digest Job
          </button>
        )}
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-800">
          {statusMsg}
        </div>
      )}

      {/* Moderation Queue */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-sm font-bold text-slate-900">
          Pending Moderation Queue ({queue.length})
        </h2>
        {queue.length === 0 ? (
          <p className="text-xs text-slate-500">All clear! No pending flags.</p>
        ) : (
          <div className="space-y-3">
            {queue.map((flag) => (
              <div
                key={flag.id}
                className="flex flex-wrap items-start justify-between gap-4 rounded-xl border border-slate-200 p-4"
              >
                <div className="space-y-1">
                  <div className="text-xs text-slate-500">
                    Reported by <strong>@{flag.reporter?.username}</strong>
                    {flag.toxicityScore !== null && flag.toxicityScore !== undefined && (
                      <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800">
                        Toxicity: {flag.toxicityScore}
                      </span>
                    )}
                  </div>
                  <div className="text-sm font-semibold text-slate-900">Reason: {flag.reason}</div>
                  {flag.targetPost && (
                    <div className="rounded bg-slate-50 p-2 text-xs text-slate-700">
                      Post: <strong>{flag.targetPost.title}</strong>
                    </div>
                  )}
                  {flag.targetComment && (
                    <div className="rounded bg-slate-50 p-2 text-xs text-slate-700">
                      Comment: {flag.targetComment.contentMd}
                    </div>
                  )}
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => resolveFlag(flag.id, 'APPROVED')}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove Content
                  </button>
                  <button
                    type="button"
                    onClick={() => resolveFlag(flag.id, 'REJECTED')}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Dismiss
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Members Directory */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="mb-3 flex items-center gap-1.5 text-sm font-bold text-slate-900">
          <UserX className="h-4 w-4" /> Member Access Control
        </h2>
        <div className="divide-y divide-slate-100">
          {users
            .filter((u) => u.id !== user.id)
            .map((u) => (
              <div key={u.id} className="flex items-center justify-between py-2.5 text-sm">
                <div>
                  <span className="font-semibold">@{u.username}</span>{' '}
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold">
                    {u.role}
                  </span>
                  {u.isBanned && (
                    <span className="ml-2 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                      BANNED
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => toggleBan(u)}
                  className={`rounded-lg px-3 py-1 text-xs font-semibold ${
                    u.isBanned
                      ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      : 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                  }`}
                >
                  {u.isBanned ? 'Unban' : 'Ban User'}
                </button>
              </div>
            ))}
        </div>
      </section>

      {/* Admin Webhooks */}
      {user.role === 'ADMIN' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 flex items-center gap-1.5 text-sm font-bold text-slate-900">
            <Webhook className="h-4 w-4" /> Outbound Webhooks
          </h2>
          <form onSubmit={addWebhook} className="mb-4 flex gap-2">
            <input
              type="url"
              required
              value={hookUrl}
              onChange={(e) => setHookUrl(e.target.value)}
              placeholder="https://example.com/webhooks/community"
              className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-600"
            />
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              Register Webhook
            </button>
          </form>
          <div className="space-y-2 text-xs">
            {webhooks.map((w) => (
              <div
                key={w.id}
                className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2"
              >
                <span className="font-mono">{w.url}</span>
                <span className="text-slate-500">{(w.events || []).join(', ')}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
