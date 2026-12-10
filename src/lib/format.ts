import type { LiveLocation, MemberStatus, Profile } from './types';

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function timeAgo(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return 'never';
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d} d ago`;
  return new Date(iso).toLocaleDateString();
}

export function formatTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

/** Online = app reported within 5 minutes; idle = within 30 minutes. */
export function memberStatus(profile: Profile, loc: LiveLocation | null, now = Date.now()): MemberStatus {
  if (loc && !loc.sharing_enabled) return 'paused';
  const seen = profile.last_seen ? new Date(profile.last_seen).getTime() : 0;
  const age = now - seen;
  if (age < 5 * 60_000) return 'online';
  if (age < 30 * 60_000) return 'idle';
  return 'offline';
}

export const statusLabel: Record<MemberStatus, string> = {
  online: 'Active now',
  idle: 'Recently active',
  offline: 'Offline',
  paused: 'Sharing paused',
};

export const statusColor: Record<MemberStatus, string> = {
  online: '#16A34A',
  idle: '#F59E0B',
  offline: '#94A3B8',
  paused: '#64748B',
};

/** Great-circle distance in metres. */
export function distanceMeters(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const la1 = (a.lat * Math.PI) / 180;
  const la2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function formatDistance(m: number): string {
  if (m < 1000) return `${Math.round(m)} m`;
  return `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`;
}

export function batteryIcon(level: number | null, charging: boolean | null):
  'battery-charging' | 'battery-full' | 'battery-half' | 'battery-dead' {
  if (charging) return 'battery-charging';
  if (level == null) return 'battery-half';
  if (level > 0.6) return 'battery-full';
  if (level > 0.15) return 'battery-half';
  return 'battery-dead';
}
