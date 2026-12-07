// DIET Academic Assessment & Management System - Neon Data API Client
import { createClient } from '@supabase/supabase-js';
import type { Database } from './types';

const NEON_DATA_API_URL =
  import.meta.env.VITE_NEON_DATA_API_URL ||
  'https://ep-delicate-dream-bd7f4frb.apirest.c-8.us-east-2.aws.neon.tech/neondb/rest/v1';
const NEON_BASE_URL = NEON_DATA_API_URL
  ? NEON_DATA_API_URL.replace(/\/rest\/v1\/?$/, '')
  : (import.meta.env.VITE_SUPABASE_URL || '');

const NEON_AUTH_BASE_URL =
  import.meta.env.VITE_NEON_AUTH_BASE_URL ||
  'https://ep-delicate-dream-bd7f4frb.neonauth.c-8.us-east-2.aws.neon.tech/neondb/auth';

const DEFAULT_KEY = NEON_DATA_API_URL
  ? 'neon-data-api'
  : (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'neon-data-api');

export const getAuthToken = (): string => {
  try {
    return localStorage.getItem('neon_auth_jwt') || '';
  } catch {
    return '';
  }
};

export const isJwtExpired = (token: string, skewSeconds = 30): boolean => {
  if (!token) return true;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return true;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(base64));
    if (!payload?.exp) return false;
    return Math.floor(Date.now() / 1000) >= payload.exp - skewSeconds;
  } catch {
    return true;
  }
};

let inflightRefresh: Promise<string | null> | null = null;

async function fetchWithTimeout(
  url: RequestInfo | URL,
  options: RequestInit = {},
  timeoutMs = 12000,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const existingSignal = options.signal;
  const onAbort = () => controller.abort();
  if (existingSignal) {
    if (existingSignal.aborted) {
      controller.abort();
    } else {
      existingSignal.addEventListener('abort', onAbort, { once: true });
    }
  }
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    if (existingSignal) {
      existingSignal.removeEventListener('abort', onAbort);
    }
  }
}

export const refreshNeonJwt = async (): Promise<string | null> => {
  if (inflightRefresh) return inflightRefresh;

  inflightRefresh = (async () => {
    try {
      if (typeof window === 'undefined') return null;
      const res = await fetchWithTimeout(
        `${NEON_AUTH_BASE_URL}/token`,
        {
          headers: { Origin: window.location.origin },
          credentials: 'include',
        },
        8000,
      );
      if (!res.ok) return null;
      const data = await res.json().catch(() => null);
      if (data?.token) {
        localStorage.setItem('neon_auth_jwt', data.token);
        return data.token as string;
      }
      return null;
    } catch {
      return null;
    } finally {
      inflightRefresh = null;
    }
  })();

  return inflightRefresh;
};

export const supabase = createClient<Database>(
  NEON_BASE_URL,
  getAuthToken() || DEFAULT_KEY,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
    global: {
      fetch: async (url: RequestInfo | URL, options: RequestInit = {}): Promise<Response> => {
        const buildHeaders = (jwt: string) => {
          const headers = new Headers(options.headers);
          if (jwt) {
            headers.set('Authorization', `Bearer ${jwt}`);
          } else if (NEON_DATA_API_URL) {
            headers.delete('Authorization');
          }
          if (NEON_DATA_API_URL) {
            headers.delete('apikey');
          }
          return headers;
        };

        let token = getAuthToken();
        if (token && isJwtExpired(token)) {
          const refreshed = await refreshNeonJwt();
          if (refreshed) token = refreshed;
        }

        let res = await fetchWithTimeout(url, { ...options, headers: buildHeaders(token) });
        if (res.status === 401 && token) {
          const refreshed = await refreshNeonJwt();
          if (refreshed && refreshed !== token) {
            res = await fetchWithTimeout(url, { ...options, headers: buildHeaders(refreshed) });
          }
        }
        return res;
      },
    },
  }
);
