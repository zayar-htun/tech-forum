'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, ApiError } from './api';
import { useAuth } from './auth-context';
import { Advertiser } from './types';

export type Gate<T> =
  | { kind: 'loading' }
  | { kind: 'blocked'; title: string; text: string }
  | { kind: 'ready'; advertiser: Advertiser; data: T };

/**
 * Loads my approved advertiser account plus page data.
 * Sends logged-out people to /login and shows a message if not approved yet.
 */
export function useApprovedAdvertiser<T>(load: (token: string) => Promise<T>, deps: unknown[] = []) {
  const { token, ready } = useAuth();
  const router = useRouter();
  const [gate, setGate] = useState<Gate<T>>({ kind: 'loading' });

  useEffect(() => {
    if (!ready) return;
    if (!token) {
      router.replace('/login');
      return;
    }
    (async () => {
      try {
        const { advertiser } = await api<{ advertiser: Advertiser | null }>('/advertisers/me', { token });
        if (advertiser?.status !== 'approved') {
          return setGate({ kind: 'blocked', title: 'Your account is not approved yet', text: 'You can create ads once our team has approved your advertiser account.' });
        }
        setGate({ kind: 'ready', advertiser, data: await load(token) });
      } catch (e) {
        const notFound = e instanceof ApiError && e.status === 404;
        setGate({ kind: 'blocked', title: notFound ? 'Not found' : 'Something went wrong', text: (e as Error).message });
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, token, ...deps]);

  return { gate, setGate, token };
}
