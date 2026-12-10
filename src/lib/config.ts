import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Backend connection settings.
 *
 * Two ways to configure the app:
 *  1. Build time: set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY
 *     (in a .env file or as GitHub Actions secrets). The APK then works out of the box.
 *  2. Run time: if nothing was baked in, the app asks for the URL + key (or a
 *     "connection code" copied from another family member's phone) on first launch.
 */
export type ServerConfig = { url: string; anonKey: string };

const STORAGE_KEY = 'kinmap.serverConfig';

const BUILT_IN: ServerConfig | null =
  process.env.EXPO_PUBLIC_SUPABASE_URL && process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY
    ? {
        url: process.env.EXPO_PUBLIC_SUPABASE_URL.trim(),
        anonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY.trim(),
      }
    : null;

export const hasBuiltInConfig = BUILT_IN !== null;

export async function loadServerConfig(): Promise<ServerConfig | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ServerConfig;
      if (parsed?.url && parsed?.anonKey) return parsed;
    }
  } catch {
    // corrupted value: fall through to built-in config
  }
  return BUILT_IN;
}

export async function saveServerConfig(cfg: ServerConfig): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
}

export async function clearServerConfig(): Promise<void> {
  await AsyncStorage.removeItem(STORAGE_KEY);
}

export function normaliseUrl(url: string): string {
  let u = url.trim();
  if (u && !/^https?:\/\//i.test(u)) u = `https://${u}`;
  return u.replace(/\/+$/, '');
}

export function validateConfig(cfg: ServerConfig): string | null {
  if (!/^https?:\/\/[^\s/]+/i.test(cfg.url)) return 'Enter a valid server URL, e.g. https://abcd.supabase.co';
  if (cfg.anonKey.trim().length < 20) return 'The API key looks too short. Copy the "anon" / "publishable" key.';
  return null;
}

/** A compact, copy-pasteable string so one family member can configure others' phones. */
export function encodeConnectionCode(cfg: ServerConfig): string {
  return 'KM1.' + base64Encode(JSON.stringify({ u: cfg.url, k: cfg.anonKey }));
}

export function decodeConnectionCode(code: string): ServerConfig | null {
  try {
    const trimmed = code.trim().replace(/\s+/g, '');
    if (!trimmed.startsWith('KM1.')) return null;
    const obj = JSON.parse(base64Decode(trimmed.slice(4)));
    if (typeof obj.u === 'string' && typeof obj.k === 'string') return { url: obj.u, anonKey: obj.k };
  } catch {
    /* invalid */
  }
  return null;
}

// Small dependency-free base64 (ASCII only, which URLs and JWT keys are).
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function base64Encode(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i += 3) {
    const a = input.charCodeAt(i), b = input.charCodeAt(i + 1), c = input.charCodeAt(i + 2);
    const n = (a << 16) | ((b || 0) << 8) | (c || 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63];
    out += Number.isNaN(b) ? '=' : B64[(n >> 6) & 63];
    out += Number.isNaN(c) ? '=' : B64[n & 63];
  }
  return out;
}
function base64Decode(input: string): string {
  const clean = input.replace(/[^A-Za-z0-9+/]/g, '');
  let out = '';
  for (let i = 0; i < clean.length; i += 4) {
    const n =
      (B64.indexOf(clean[i]) << 18) |
      (B64.indexOf(clean[i + 1]) << 12) |
      ((B64.indexOf(clean[i + 2] ?? 'A') & 63) << 6) |
      (B64.indexOf(clean[i + 3] ?? 'A') & 63);
    out += String.fromCharCode((n >> 16) & 255);
    if (clean[i + 2] !== undefined) out += String.fromCharCode((n >> 8) & 255);
    if (clean[i + 3] !== undefined) out += String.fromCharCode(n & 255);
  }
  return out;
}
