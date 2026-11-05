import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, ApiError, setUnauthorizedHandler } from './api';

export interface Admin {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

interface AuthState {
  token: string | null;
  admin: Admin | null;
  /** false until the saved login has been checked */
  ready: boolean;
  login: (token: string, admin: Admin) => void;
  logout: (message?: string) => void;
  /** shown once on the login page, e.g. "Your session expired" */
  notice: string;
}

const KEY = 'lf_admin_token';
const Ctx = createContext<AuthState | null>(null);

const read = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
const write = (v: string | null) => {
  try {
    if (v) localStorage.setItem(KEY, v);
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode: stays logged in for this tab only */
  }
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(read);
  const [admin, setAdmin] = useState<Admin | null>(null);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState('');

  const logout = useCallback((message = '') => {
    write(null);
    setToken(null);
    setAdmin(null);
    setNotice(message);
  }, []);

  const login = useCallback((t: string, a: Admin) => {
    write(t);
    setToken(t);
    setAdmin(a);
    setNotice('');
  }, []);

  // Check the saved login once when the panel opens.
  useEffect(() => {
    if (!token) {
      setReady(true);
      return;
    }
    if (admin) return;
    api<Admin>('/admin/auth/me', { token, quiet: true })
      .then(setAdmin)
      .catch((e) => {
        if (e instanceof ApiError && e.status === 0) {
          // server unreachable: keep the saved login so a reload tries again
          setToken(null);
          setNotice("Can't reach the server right now. Reload the page to try again.");
        } else logout('Please log in again.');
      })
      .finally(() => setReady(true));
  }, [token, admin, logout]);

  // Any 401 → log out. A 403 → check we are still an admin.
  useEffect(() => {
    setUnauthorizedHandler((status) => {
      if (status === 401) return logout('Your session has ended. Please log in again.');
      const t = read();
      if (t) api('/admin/auth/me', { token: t, quiet: true }).catch((e) => e.status !== 0 && logout('Your admin access was removed.'));
    });
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  const value = useMemo(() => ({ token, admin, ready, login, logout, notice }), [token, admin, ready, login, logout, notice]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside <AuthProvider>');
  return v;
}
