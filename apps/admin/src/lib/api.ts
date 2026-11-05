// One place for every call to the backend.

export const API_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api').replace(/\/$/, '');
export const FORUM_URL = (import.meta.env.VITE_FORUM_URL ?? 'http://localhost:3000').replace(/\/$/, '');
export const ADS_URL = (import.meta.env.VITE_ADS_URL ?? 'http://localhost:3001').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(public status: number, message: string, public data: Record<string, unknown> = {}) {
    super(message);
  }
}

/**
 * Called on 401 (login expired) and 403 (not allowed). The auth provider logs out on 401,
 * and on 403 checks whether this account is still an admin.
 */
let onUnauthorized: ((status: number) => void) | null = null;
export const setUnauthorizedHandler = (fn: ((status: number) => void) | null) => {
  onUnauthorized = fn;
};

export async function api<T>(
  path: string,
  options: { method?: string; body?: unknown; token?: string | null; quiet?: boolean } = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      cache: 'no-store',
    });
  } catch {
    throw new ApiError(0, "Can't reach the server. Check your connection and try again.");
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if ((res.status === 401 || res.status === 403) && options.token && !options.quiet && onUnauthorized) onUnauthorized(res.status);
    const msg = Array.isArray(data.message) ? data.message.join('. ') : data.message;
    throw new ApiError(res.status, msg ?? 'Something went wrong', data);
  }
  return data as T;
}
