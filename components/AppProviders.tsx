'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Language, ThemePreference } from '@/lib/i18n';

export interface ClientUserSession {
  sub: string;
  username: string;
  name: string;
  email: string;
  vzMail: string;
  authMode: 'vzaccounts' | 'workspace';
}

interface AppContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  theme: ThemePreference;
  setTheme: (theme: ThemePreference) => void;
  resolvedDark: boolean;
  user: ClientUserSession | null;
  sessionLoading: boolean;
  demoWorkspaceEnabled: boolean;
  refreshSession: () => Promise<void>;
  signInWorkspace: () => Promise<boolean>;
  signOut: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

const LANG_KEY = 'nurdb_lang';
const THEME_KEY = 'nurdb_theme';

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Language>('id');
  const [theme, setThemeState] = useState<ThemePreference>('dark');
  const [resolvedDark, setResolvedDark] = useState<boolean>(true);
  const [user, setUser] = useState<ClientUserSession | null>(null);
  const [sessionLoading, setSessionLoading] = useState<boolean>(true);
  const [demoWorkspaceEnabled, setDemoWorkspaceEnabled] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const savedLang = window.localStorage.getItem(LANG_KEY);
        if (savedLang === 'id' || savedLang === 'en') {
          setLangState(savedLang);
        }
        const savedTheme = window.localStorage.getItem(THEME_KEY);
        if (savedTheme === 'system' || savedTheme === 'light' || savedTheme === 'dark') {
          setThemeState(savedTheme);
        }
      } catch {
        // Ignore storage access restrictions
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const isDark = theme === 'dark' || (theme === 'system' && media.matches);
      setResolvedDark(isDark);
      const root = document.documentElement;
      if (isDark) {
        root.classList.add('dark');
      } else {
        root.classList.remove('dark');
      }
    };
    const raf = window.requestAnimationFrame(apply);
    media.addEventListener('change', apply);
    return () => {
      window.cancelAnimationFrame(raf);
      media.removeEventListener('change', apply);
    };
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    try {
      window.localStorage.setItem(LANG_KEY, next);
    } catch {
      // Ignore storage error
    }
  }, []);

  const setTheme = useCallback((next: ThemePreference) => {
    setThemeState(next);
    try {
      window.localStorage.setItem(THEME_KEY, next);
    } catch {
      // Ignore storage error
    }
  }, []);

  const refreshSession = useCallback(async () => {
    setSessionLoading(true);
    try {
      const res = await fetch('/api/auth/session', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (res.ok) {
        const data = (await res.json()) as {
          authenticated?: boolean;
          demoWorkspaceEnabled?: boolean;
          user?: ClientUserSession | null;
        };
        setDemoWorkspaceEnabled(Boolean(data.demoWorkspaceEnabled));
        setUser(data.authenticated && data.user ? data.user : null);
      } else {
        setDemoWorkspaceEnabled(false);
        setUser(null);
      }
    } catch {
      setDemoWorkspaceEnabled(false);
      setUser(null);
    } finally {
      setSessionLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/auth/session', {
          credentials: 'same-origin',
          cache: 'no-store',
        });
        if (cancelled) return;
        if (res.ok) {
          const data = (await res.json()) as {
            authenticated?: boolean;
            demoWorkspaceEnabled?: boolean;
            user?: ClientUserSession | null;
          };
          setDemoWorkspaceEnabled(Boolean(data.demoWorkspaceEnabled));
          setUser(data.authenticated && data.user ? data.user : null);
        } else {
          setDemoWorkspaceEnabled(false);
          setUser(null);
        }
      } catch {
        if (!cancelled) {
          setDemoWorkspaceEnabled(false);
          setUser(null);
        }
      } finally {
        if (!cancelled) setSessionLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const signInWorkspace = useCallback(async (): Promise<boolean> => {
    if (!demoWorkspaceEnabled) return false;
    try {
      const res = await fetch('/api/auth/workspace', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'content-type': 'application/json',
          'x-requested-with': 'nurdb-console',
        },
        body: JSON.stringify({}),
      });
      if (!res.ok) return false;
      const data = (await res.json()) as { user?: ClientUserSession };
      if (data.user) {
        setUser(data.user);
        return true;
      }
      await refreshSession();
      return true;
    } catch {
      return false;
    }
  }, [demoWorkspaceEnabled, refreshSession]);

  useEffect(() => {
    let channel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        channel = new BroadcastChannel('nurdb_auth');
        channel.onmessage = (evt) => {
          if (evt.data?.type === 'logout') {
            setUser(null);
          }
        };
      }
    } catch {
      // Ignore environments without BroadcastChannel
    }

    const onStorage = (evt: StorageEvent) => {
      if (evt.key === 'nurdb_auth_logout_ts') {
        setUser(null);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
      try {
        channel?.close();
      } catch {
        // Ignore close error
      }
    };
  }, []);

  const signOut = useCallback(async () => {
    try {
      await fetch('/api/auth/session', {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: { 'x-requested-with': 'nurdb-console' },
      });
    } finally {
      setUser(null);
      try {
        window.localStorage.setItem('nurdb_auth_logout_ts', String(Date.now()));
        if (typeof BroadcastChannel !== 'undefined') {
          const ch = new BroadcastChannel('nurdb_auth');
          ch.postMessage({ type: 'logout' });
          ch.close();
        }
      } catch {
        // Ignore storage / BroadcastChannel restrictions
      }
    }
  }, []);

  return (
    <AppContext.Provider
      value={{
        lang,
        setLang,
        theme,
        setTheme,
        resolvedDark,
        user,
        sessionLoading,
        demoWorkspaceEnabled,
        refreshSession,
        signInWorkspace,
        signOut,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProviders');
  }
  return ctx;
}
