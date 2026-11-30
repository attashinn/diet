// DIET Academic Assessment & Management System - Neon Data API Client
import { createClient } from '@supabase/supabase-js';
import type { Database } from './types';

const NEON_DATA_API_URL = import.meta.env.VITE_NEON_DATA_API_URL || '';
const NEON_BASE_URL = NEON_DATA_API_URL
  ? NEON_DATA_API_URL.replace(/\/rest\/v1\/?$/, '')
  : (import.meta.env.VITE_SUPABASE_URL || '');

const DEFAULT_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';

export const getAuthToken = (): string => {
  try {
    return localStorage.getItem('neon_auth_jwt') || '';
  } catch {
    return '';
  }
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
      fetch: (url, options = {}) => {
        const headers = new Headers(options.headers || {});
        const token = getAuthToken();
        if (token) {
          headers.set('Authorization', `Bearer ${token}`);
        }
        return fetch(url, { ...options, headers });
      }
    }
  }
);
