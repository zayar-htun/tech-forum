'use client';

import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api';
import { PublicUser } from './types';

export interface OtpSent {
  sent: boolean;
  expiresInSeconds: number;
  resendInSeconds: number;
}

interface Session {
  token: string;
  user: PublicUser;
  isNewUser: boolean;
}

interface AuthState {
  user: PublicUser | null;
  token: string | null;
  ready: boolean;
  /** Step 1 of email sign-in: send a 6-digit code */
  requestOtp: (email: string) => Promise<OtpSent>;
  /** Step 2: check the code. For sign-up also pass the name. */
  verifyOtp: (data: {
    email: string;
    code: string;
    mode: 'signup' | 'login';
    name?: string;
  }) => Promise<Session>;
  /** Credential from the Google button */
  googleSignIn: (credential: string) => Promise<Session>;
  /** Reload the logged-in user (e.g. after changing the name) */
  refreshUser: () => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthState | null>(null);
const TOKEN_KEY = 'lf_token';

function readToken() {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function writeToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable: session lasts until page reload */
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  // Restore the session on page load.
  useEffect(() => {
    const saved = readToken();
    if (!saved) return setReady(true);
    api<PublicUser>('/auth/me', { token: saved })
      .then((u) => {
        setUser(u);
        setToken(saved);
      })
      .catch(() => writeToken(null))
      .finally(() => setReady(true));
  }, []);

  const start = useCallback((s: Session) => {
    writeToken(s.token);
    setToken(s.token);
    setUser(s.user);
    return s;
  }, []);

  const requestOtp = useCallback(
    (email: string) => api<OtpSent>('/auth/otp/request', { method: 'POST', body: { email } }),
    [],
  );

  const verifyOtp = useCallback(
    async (data: Parameters<AuthState['verifyOtp']>[0]) =>
      start(await api<Session>('/auth/otp/verify', { method: 'POST', body: data })),
    [start],
  );

  const googleSignIn = useCallback(
    async (credential: string) => start(await api<Session>('/auth/google', { method: 'POST', body: { credential } })),
    [start],
  );

  const refreshUser = useCallback(async () => {
    if (!token) return;
    setUser(await api<PublicUser>('/auth/me', { token }));
  }, [token]);

  const logout = useCallback(() => {
    writeToken(null);
    setToken(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, token, ready, requestOtp, verifyOtp, googleSignIn, refreshUser, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
