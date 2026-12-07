export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

export const WS_BASE =
  process.env.NEXT_PUBLIC_WS_URL || 'http://localhost:4001';

export interface UserProfile {
  id: string;
  email?: string;
  username: string;
  name?: string | null;
  avatarUrl?: string | null;
  bio?: string | null;
  role: 'ADMIN' | 'MOD' | 'MEMBER';
}

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit & { token?: string | null } = {},
): Promise<T> {
  const { token, headers, body, ...rest } = options;
  const authToken =
    token !== undefined
      ? token
      : typeof window !== 'undefined'
        ? localStorage.getItem('pf_token')
        : null;

  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;

  const res = await fetch(`${API_BASE}${path}`, {
    ...rest,
    body,
    headers: {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      ...(headers || {}),
    },
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const errData = await res.json();
      message = Array.isArray(errData.message)
        ? errData.message.join(', ')
        : errData.message || message;
    } catch {
      // ignore
    }
    throw new Error(message);
  }

  return res.json();
}

export function resolveFileUrl(url?: string | null) {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  return `${API_BASE}${url}`;
}
