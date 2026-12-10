import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Battery from 'expo-battery';
import * as Location from 'expo-location';
import { Platform } from 'react-native';
import { colors } from './theme';
import { getSupabase } from './supabase';

export const BACKGROUND_TASK = 'kinmap-background-location';
const QUEUE_KEY = 'kinmap.pendingLocations';
const PREFS_KEY = 'kinmap.locationPrefs';
const MAX_QUEUE = 150;

export type LocationPrefs = { backgroundEnabled: boolean };

type QueuedFix = {
  lat: number;
  lng: number;
  accuracy: number | null;
  speed: number | null;
  heading: number | null;
  recordedAt: string;
};

export async function getLocationPrefs(): Promise<LocationPrefs> {
  try {
    const raw = await AsyncStorage.getItem(PREFS_KEY);
    if (raw) return { backgroundEnabled: false, ...JSON.parse(raw) };
  } catch {}
  return { backgroundEnabled: false };
}

export async function setLocationPrefs(p: Partial<LocationPrefs>): Promise<void> {
  const cur = await getLocationPrefs();
  await AsyncStorage.setItem(PREFS_KEY, JSON.stringify({ ...cur, ...p }));
}

async function batteryState(): Promise<{ level: number | null; charging: boolean | null }> {
  try {
    const [level, state] = await Promise.all([Battery.getBatteryLevelAsync(), Battery.getBatteryStateAsync()]);
    return {
      level: level >= 0 ? Math.round(level * 100) / 100 : null,
      charging: state === Battery.BatteryState.CHARGING || state === Battery.BatteryState.FULL,
    };
  } catch {
    return { level: null, charging: null };
  }
}

function toFix(loc: Location.LocationObject): QueuedFix {
  return {
    lat: loc.coords.latitude,
    lng: loc.coords.longitude,
    accuracy: loc.coords.accuracy ?? null,
    speed: loc.coords.speed != null && loc.coords.speed >= 0 ? loc.coords.speed : null,
    heading: loc.coords.heading != null && loc.coords.heading >= 0 ? loc.coords.heading : null,
    recordedAt: new Date(loc.timestamp).toISOString(),
  };
}

async function readQueue(): Promise<QueuedFix[]> {
  try {
    const raw = await AsyncStorage.getItem(QUEUE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

async function sendFix(fix: QueuedFix, battery: { level: number | null; charging: boolean | null }) {
  const client = await getSupabase();
  if (!client) throw new Error('not configured');
  const { data } = await client.auth.getSession();
  if (!data.session) throw new Error('signed out');
  const { error } = await client.rpc('report_location', {
    p_lat: fix.lat,
    p_lng: fix.lng,
    p_accuracy: fix.accuracy,
    p_speed: fix.speed,
    p_heading: fix.heading,
    p_battery: battery.level,
    p_is_charging: battery.charging,
    p_recorded_at: fix.recordedAt,
  });
  if (error) throw error;
}

let sending: Promise<void> | null = null;

/**
 * Sends the newest fix plus anything queued while offline. Fixes that fail to
 * send are queued (bounded) and retried on the next update, so history has no
 * gaps after a connectivity drop and family members see the last known spot.
 */
export async function reportLocations(locations: Location.LocationObject[]): Promise<void> {
  if (sending) await sending.catch(() => {});
  sending = (async () => {
    const queue = [...(await readQueue()), ...locations.map(toFix)].sort((a, b) =>
      a.recordedAt.localeCompare(b.recordedAt),
    );
    if (queue.length === 0) return;
    const battery = await batteryState();
    let sent = 0;
    for (const fix of queue) {
      try {
        await sendFix(fix, battery);
        sent++;
      } catch (e: any) {
        if (/signed out|not configured/.test(String(e?.message))) {
          await AsyncStorage.removeItem(QUEUE_KEY);
          return;
        }
        break; // offline or server error: keep the rest for later
      }
    }
    const rest = queue.slice(sent).slice(-MAX_QUEUE);
    if (rest.length) await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(rest));
    else await AsyncStorage.removeItem(QUEUE_KEY);
  })();
  return sending;
}

export async function pendingCount(): Promise<number> {
  return (await readQueue()).length;
}

export async function clearLocationQueue(): Promise<void> {
  await AsyncStorage.removeItem(QUEUE_KEY);
}

// ---------------------------------------------------------------- permissions

export type PermissionSummary = {
  servicesEnabled: boolean;
  foreground: Location.PermissionStatus;
  background: Location.PermissionStatus;
  canAskForeground: boolean;
  canAskBackground: boolean;
};

export async function getPermissionSummary(): Promise<PermissionSummary> {
  const [servicesEnabled, fg, bg] = await Promise.all([
    Location.hasServicesEnabledAsync().catch(() => false),
    Location.getForegroundPermissionsAsync(),
    Location.getBackgroundPermissionsAsync(),
  ]);
  return {
    servicesEnabled,
    foreground: fg.status,
    background: bg.status,
    canAskForeground: fg.canAskAgain,
    canAskBackground: bg.canAskAgain,
  };
}

export async function requestForeground(): Promise<boolean> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  return status === 'granted';
}

/** Must be called after foreground permission is granted (Android 11+ opens Settings). */
export async function requestBackground(): Promise<boolean> {
  const { status } = await Location.requestBackgroundPermissionsAsync();
  return status === 'granted';
}

// ---------------------------------------------------------------- background updates

export async function isBackgroundRunning(): Promise<boolean> {
  try {
    return await Location.hasStartedLocationUpdatesAsync(BACKGROUND_TASK);
  } catch {
    return false;
  }
}

export async function startBackgroundUpdates(): Promise<void> {
  const fg = await Location.getForegroundPermissionsAsync();
  const bg = await Location.getBackgroundPermissionsAsync();
  if (fg.status !== 'granted' || bg.status !== 'granted') throw new Error('Background location permission not granted');
  if (await isBackgroundRunning()) return;
  await Location.startLocationUpdatesAsync(BACKGROUND_TASK, {
    accuracy: Location.Accuracy.Balanced,
    timeInterval: 60_000,
    distanceInterval: 40,
    deferredUpdatesInterval: 60_000,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: 'Kinmap is sharing your location',
      notificationBody: 'Your family can see where you are. Open the app to pause.',
      notificationColor: colors.primary,
      killServiceOnDestroy: false,
    },
  });
}

export async function stopBackgroundUpdates(): Promise<void> {
  if (await isBackgroundRunning()) {
    await Location.stopLocationUpdatesAsync(BACKGROUND_TASK);
  }
}

// ---------------------------------------------------------------- foreground updates

let watcher: Location.LocationSubscription | null = null;
let lastSent = 0;

/** Live updates while the app is open (used when background sharing is off). */
export async function startForegroundWatch(onFix?: (l: Location.LocationObject) => void): Promise<void> {
  if (watcher) return;
  const fg = await Location.getForegroundPermissionsAsync();
  if (fg.status !== 'granted') return;
  watcher = await Location.watchPositionAsync(
    {
      accuracy: Location.Accuracy.High,
      timeInterval: 10_000,
      distanceInterval: 10,
    },
    (loc) => {
      onFix?.(loc);
      const now = Date.now();
      if (now - lastSent < 10_000) return;
      lastSent = now;
      reportLocations([loc]).catch(() => {});
    },
  );
}

export function stopForegroundWatch(): void {
  watcher?.remove();
  watcher = null;
}

/** One-off accurate fix (used for SOS). Falls back to last known position. */
export async function getBestCurrentFix(): Promise<Location.LocationObject | null> {
  try {
    const fg = await Location.getForegroundPermissionsAsync();
    if (fg.status !== 'granted') return null;
    const timeout = new Promise<null>((r) => setTimeout(() => r(null), 8000));
    const fix = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      timeout,
    ]);
    return fix ?? (await Location.getLastKnownPositionAsync());
  } catch {
    return Location.getLastKnownPositionAsync().catch(() => null);
  }
}

export const supportsBackground = Platform.OS === 'android' || Platform.OS === 'ios';
