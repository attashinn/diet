import { useEffect, useRef, useState } from 'react';
import { getAuthToken, isJwtExpired, refreshNeonJwt } from '@/integrations/supabase/client';

export type SyncTopic =
  | 'users'
  | 'roles'
  | 'teachers'
  | 'students'
  | 'profiles'
  | 'fees'
  | 'subjects'
  | 'assignments'
  | 'routines'
  | 'attendance'
  | 'coursework'
  | 'materials'
  | 'marks'
  | 'exams'
  | 'notifications'
  | 'recycle-bin'
  | 'activity-logs'
  | 'realtime-audit'
  | 'settings'
  | 'all';

const EVENT_NAME = 'diet:sync';
const CHANNEL_NAME = 'diet-portal-sync';
const FUNCTION_URL = (
  import.meta.env.VITE_NEON_FUNCTION_URL ||
  'https://br-snowy-mountain-bdfdn4tc-api.compute.c-8.us-east-2.aws.neon.tech'
).replace(/\/$/, '');

let broadcastChannel: BroadcastChannel | null = null;
function getChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return null;
  }
  if (!broadcastChannel) {
    broadcastChannel = new BroadcastChannel(CHANNEL_NAME);
  }
  return broadcastChannel;
}

/**
 * Notify all active components and browser tabs that a domain topic changed.
 */
export function emitSync(topic: SyncTopic | SyncTopic[], broadcast = true) {
  if (typeof window === 'undefined') return;
  const topics = Array.isArray(topic) ? topic : [topic];
  const detail = { topics, ts: Date.now() };
  window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail }));
  if (broadcast) {
    try {
      getChannel()?.postMessage(detail);
    } catch {
      // Ignore BroadcastChannel errors in restricted contexts
    }
  }
}

// Singleton WebSocket client connected to Neon Function LISTEN/NOTIFY bridge
let wsInstance: WebSocket | null = null;
let wsConnected = false;
let wsConnecting = false;
let wsReconnectTimer: ReturnType<typeof setTimeout> | null = null;
let wsPingTimer: ReturnType<typeof setInterval> | null = null;
let subscriberCount = 0;

function stopWebSocket() {
  if (wsReconnectTimer) {
    clearTimeout(wsReconnectTimer);
    wsReconnectTimer = null;
  }
  if (wsPingTimer) {
    clearInterval(wsPingTimer);
    wsPingTimer = null;
  }
  if (wsInstance) {
    try {
      wsInstance.close();
    } catch {}
    wsInstance = null;
  }
  wsConnected = false;
  wsConnecting = false;
}

async function ensureWebSocket() {
  if (typeof window === 'undefined' || subscriberCount <= 0) return;
  if (wsInstance && (wsInstance.readyState === WebSocket.OPEN || wsInstance.readyState === WebSocket.CONNECTING)) {
    return;
  }
  if (wsConnecting) return;
  wsConnecting = true;

  try {
    let token = getAuthToken();
    if (!token) {
      wsConnecting = false;
      return;
    }
    if (isJwtExpired(token)) {
      const refreshed = await refreshNeonJwt();
      if (!refreshed) {
        wsConnecting = false;
        return;
      }
      token = refreshed;
    }

    const wsBase = FUNCTION_URL.replace(/^http/i, 'ws');
    const ws = new WebSocket(`${wsBase}/ws?token=${encodeURIComponent(token)}`);
    wsInstance = ws;

    ws.addEventListener('open', () => {
      wsConnected = true;
      wsConnecting = false;
      if (wsPingTimer) clearInterval(wsPingTimer);
      wsPingTimer = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send('ping');
        }
      }, 25000);
    });

    ws.addEventListener('message', (event) => {
      try {
        const msg = JSON.parse(String(event.data));
        if (msg?.topic) {
          emitSync(msg.topic as SyncTopic, false);
        }
      } catch {
        // Ignore non-JSON frames
      }
    });

    const handleCloseOrError = () => {
      wsConnected = false;
      wsConnecting = false;
      if (wsPingTimer) {
        clearInterval(wsPingTimer);
        wsPingTimer = null;
      }
      if (wsInstance === ws) {
        wsInstance = null;
      }
      if (subscriberCount > 0 && document.visibilityState === 'visible' && !wsReconnectTimer) {
        wsReconnectTimer = setTimeout(() => {
          wsReconnectTimer = null;
          void ensureWebSocket();
        }, 4000);
      }
    };

    ws.addEventListener('close', handleCloseOrError);
    ws.addEventListener('error', handleCloseOrError);
  } catch {
    wsConnecting = false;
  }
}

interface UseLiveSyncOptions {
  intervalMs?: number;
  enabled?: boolean;
}

/**
 * Subscribe to real-time Neon Postgres NOTIFY WebSocket pushes, cross-tab sync,
 * and visibility-aware fallback polling.
 */
export function useLiveSync(
  topics: SyncTopic[],
  onRefresh: () => void | Promise<void>,
  options: UseLiveSyncOptions = {}
) {
  const { intervalMs = 15000, enabled = true } = options;
  const callbackRef = useRef(onRefresh);
  callbackRef.current = onRefresh;
  const topicsKey = topics.join(',');
  const [lastSyncedAt, setLastSyncedAt] = useState<number>(() => Date.now());

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return;

    subscriberCount++;
    void ensureWebSocket();

    const topicSet = new Set<SyncTopic>(topicsKey.split(',').filter(Boolean) as SyncTopic[]);
    let timer: ReturnType<typeof setInterval> | null = null;
    let disposed = false;

    const triggerRefresh = async () => {
      if (disposed) return;
      try {
        await callbackRef.current();
        if (!disposed) setLastSyncedAt(Date.now());
      } catch {
        // Callers handle their own errors
      }
    };

    const matchesTopic = (incoming?: SyncTopic[]) => {
      if (!incoming || incoming.length === 0) return true;
      return incoming.includes('all') || topicSet.has('all') || incoming.some((t) => topicSet.has(t));
    };

    const handleWindowSync = (e: Event) => {
      const detail = (e as CustomEvent<{ topics?: SyncTopic[] }>).detail;
      if (matchesTopic(detail?.topics)) {
        void triggerRefresh();
      }
    };

    const channel = getChannel();
    const handleBroadcast = (e: MessageEvent<{ topics?: SyncTopic[] }>) => {
      if (matchesTopic(e.data?.topics)) {
        void triggerRefresh();
      }
    };

    const startPolling = () => {
      if (timer || intervalMs <= 0) return;
      timer = setInterval(() => {
        if (document.visibilityState === 'visible') {
          if (!wsConnected) {
            void ensureWebSocket();
          }
          void triggerRefresh();
        }
      }, intervalMs);
    };

    const stopPolling = () => {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void ensureWebSocket();
        void triggerRefresh();
        startPolling();
      } else {
        stopPolling();
      }
    };

    const handleFocus = () => {
      if (document.visibilityState === 'visible') {
        void ensureWebSocket();
        void triggerRefresh();
      }
    };

    window.addEventListener(EVENT_NAME, handleWindowSync);
    window.addEventListener('focus', handleFocus);
    channel?.addEventListener('message', handleBroadcast);
    document.addEventListener('visibilitychange', handleVisibility);
    if (document.visibilityState === 'visible') {
      startPolling();
    }

    return () => {
      disposed = true;
      subscriberCount = Math.max(0, subscriberCount - 1);
      if (subscriberCount === 0) {
        stopWebSocket();
      }
      stopPolling();
      window.removeEventListener(EVENT_NAME, handleWindowSync);
      window.removeEventListener('focus', handleFocus);
      channel?.removeEventListener('message', handleBroadcast);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [topicsKey, intervalMs, enabled]);

  return { lastSyncedAt };
}
