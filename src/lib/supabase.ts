import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, processLock, type SupabaseClient } from '@supabase/supabase-js';
import { loadServerConfig, type ServerConfig } from './config';

let client: SupabaseClient | null = null;
let clientKey = '';

function build(cfg: ServerConfig): SupabaseClient {
  return createClient(cfg.url, cfg.anonKey, {
    auth: {
      storage: AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
      lock: processLock,
    },
    realtime: { params: { eventsPerSecond: 10 } },
  });
}

/** Returns the shared client, creating it from the stored config. Null if not configured. */
export async function getSupabase(): Promise<SupabaseClient | null> {
  const cfg = await loadServerConfig();
  if (!cfg) return null;
  const key = `${cfg.url}|${cfg.anonKey}`;
  if (!client || key !== clientKey) {
    client = build(cfg);
    clientKey = key;
  }
  return client;
}

/** Synchronous access once the app has initialised. Throws if not configured. */
export function supabase(): SupabaseClient {
  if (!client) throw new Error('Backend not configured');
  return client;
}

/** Quick reachability + key check used by the server setup screen. */
export async function testConnection(cfg: ServerConfig): Promise<string | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(`${cfg.url}/auth/v1/settings`, {
      headers: { apikey: cfg.anonKey },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (res.status === 401 || res.status === 403) return 'The server rejected this API key.';
    if (!res.ok) return `Server responded with ${res.status}. Check the URL.`;
    return null;
  } catch {
    return 'Could not reach the server. Check the URL and your internet connection.';
  }
}

/** Turns Supabase/Postgres errors into short, human-readable messages. */
export function friendlyError(e: unknown): string {
  const msg =
    (e && typeof e === 'object' && 'message' in e && typeof (e as any).message === 'string'
      ? (e as any).message
      : String(e)) || 'Something went wrong';
  if (/network request failed|fetch failed|Failed to fetch/i.test(msg))
    return 'No internet connection. Please try again.';
  if (/Invalid login credentials/i.test(msg)) return 'Incorrect email or password.';
  if (/Email not confirmed/i.test(msg)) return 'Please confirm your email first. Check your inbox for the link.';
  if (/User already registered/i.test(msg)) return 'An account with this email already exists. Try signing in.';
  if (/Password should be at least/i.test(msg)) return 'Password must be at least 6 characters.';
  if (/rate limit/i.test(msg)) return 'Too many attempts. Please wait a minute and try again.';
  if (/JWT expired/i.test(msg)) return 'Your session expired. Please sign in again.';
  return msg;
}
