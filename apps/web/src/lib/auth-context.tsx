'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { apiFetch, UserProfile, WS_BASE } from './api';

export interface NotificationItem {
  id: string;
  kind: string;
  payload: Record<string, any>;
  seen: boolean;
  createdAt: string;
}

interface AuthContextValue {
  user: UserProfile | null;
  token: string | null;
  loading: boolean;
  notifications: NotificationItem[];
  unreadCount: number;
  login: (token: string, refreshToken: string, user: UserProfile) => void;
  logout: () => void;
  refreshNotifications: () => Promise<void>;
  markAllSeen: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const refreshNotifications = useCallback(async () => {
    const activeToken = localStorage.getItem('pf_token');
    if (!activeToken) {
      setNotifications([]);
      return;
    }
    try {
      const items = await apiFetch<NotificationItem[]>('/notify', { token: activeToken });
      setNotifications(items);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    // Register PWA service worker
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }

    const savedToken = localStorage.getItem('pf_token');
    if (!savedToken) {
      setLoading(false);
      return;
    }

    setToken(savedToken);
    apiFetch<UserProfile>('/auth/me', { token: savedToken })
      .then((me) => {
        setUser(me);
        refreshNotifications();
      })
      .catch(() => {
        localStorage.removeItem('pf_token');
        localStorage.removeItem('pf_refresh');
        setToken(null);
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, [refreshNotifications]);

  // Listen for real-time notifications via Socket.IO when signed in
  useEffect(() => {
    if (!token || !user) return;
    const socket = io(WS_BASE, {
      auth: { token },
      transports: ['websocket', 'polling'],
    });
    socket.on('notify:new', (notif: NotificationItem) => {
      setNotifications((prev) => [notif, ...prev]);
    });
    return () => {
      socket.close();
    };
  }, [token, user]);

  const login = (newToken: string, refreshToken: string, newUser: UserProfile) => {
    localStorage.setItem('pf_token', newToken);
    localStorage.setItem('pf_refresh', refreshToken);
    setToken(newToken);
    setUser(newUser);
    refreshNotifications();
  };

  const logout = () => {
    localStorage.removeItem('pf_token');
    localStorage.removeItem('pf_refresh');
    setToken(null);
    setUser(null);
    setNotifications([]);
  };

  const markAllSeen = async () => {
    if (!token) return;
    await apiFetch('/notify/seen', { method: 'POST', token });
    setNotifications((prev) => prev.map((n) => ({ ...n, seen: true })));
  };

  const unreadCount = notifications.filter((n) => !n.seen).length;

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        notifications,
        unreadCount,
        login,
        logout,
        refreshNotifications,
        markAllSeen,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
