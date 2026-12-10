import NetInfo from '@react-native-community/netinfo';
import * as Location from 'expo-location';
import type { LocationObject } from 'expo-location';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Linking } from 'react-native';
import {
  getLocationPrefs,
  getPermissionSummary,
  isBackgroundRunning,
  pendingCount,
  reportLocations,
  requestBackground,
  requestForeground,
  setLocationPrefs,
  startBackgroundUpdates,
  startForegroundWatch,
  stopBackgroundUpdates,
  stopForegroundWatch,
  type PermissionSummary,
} from '../lib/location';
import { friendlyError } from '../lib/supabase';
import { useAuth } from './AuthProvider';
import { useFamily } from './FamilyProvider';

type SharingState = {
  permissions: PermissionSummary | null;
  sharingEnabled: boolean;
  backgroundEnabled: boolean;
  backgroundRunning: boolean;
  online: boolean;
  pending: number;
  myFix: LocationObject | null;
  refreshPermissions: () => Promise<PermissionSummary>;
  askForeground: () => Promise<boolean>;
  setSharing: (on: boolean) => Promise<void>;
  setBackground: (on: boolean) => Promise<boolean>;
  openSettings: () => void;
};

const Ctx = createContext<SharingState | null>(null);

export function SharingProvider({ children }: { children: React.ReactNode }) {
  const { client, session } = useAuth();
  const { me, families, loaded: familiesLoaded } = useFamily();
  const [permissions, setPermissions] = useState<PermissionSummary | null>(null);
  const [backgroundEnabled, setBackgroundEnabled] = useState(false);
  const [backgroundRunning, setBackgroundRunning] = useState(false);
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [myFix, setMyFix] = useState<LocationObject | null>(null);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const sharingEnabled = me?.location ? me.location.sharing_enabled : true;
  const inFamily = families.length > 0;
  const syncing = useRef(false);
  const resync = useRef(false);

  const refreshPermissions = useCallback(async () => {
    const p = await getPermissionSummary();
    setPermissions(p);
    return p;
  }, []);

  useEffect(() => {
    getLocationPrefs().then((p) => setBackgroundEnabled(p.backgroundEnabled));
    refreshPermissions();
    const sub = AppState.addEventListener('change', (s) => {
      setAppActive(s === 'active');
      if (s === 'active') refreshPermissions();
    });
    const net = NetInfo.addEventListener((s) => setOnline(s.isConnected !== false && s.isInternetReachable !== false));
    return () => {
      sub.remove();
      net();
    };
  }, [refreshPermissions]);

  /**
   * Single place that decides what should be running:
   *  - background service when the user opted in and granted "Allow all the time"
   *  - otherwise a foreground watcher while the app is open
   */
  const sync = useCallback(async () => {
    if (!familiesLoaded) return; // don't stop a running service before we know the user's families
    if (syncing.current) {
      resync.current = true;
      return;
    }
    syncing.current = true;
    try {
      const perms = permissions ?? (await refreshPermissions());
      const signedIn = !!session && !!client;
      const fgOk = perms.foreground === 'granted' && perms.servicesEnabled;
      const wantBackground =
        signedIn && inFamily && sharingEnabled && backgroundEnabled && fgOk && perms.background === 'granted';
      if (wantBackground) {
        await startBackgroundUpdates().catch((e) => console.warn('bg start', e));
        stopForegroundWatch();
      } else {
        await stopBackgroundUpdates().catch(() => {});
        if (signedIn && inFamily && sharingEnabled && fgOk && appActive) {
          await startForegroundWatch((l) => setMyFix(l));
        } else {
          stopForegroundWatch();
        }
      }
      // Keep our own blue dot fresh even when the background service does the reporting.
      if (wantBackground && appActive) await startForegroundWatchForDisplay(setMyFix);
      setBackgroundRunning(await isBackgroundRunning());
    } finally {
      syncing.current = false;
      if (resync.current) {
        resync.current = false;
        setTimeout(() => syncRef.current?.(), 0);
      }
    }
  }, [familiesLoaded, permissions, refreshPermissions, session, client, inFamily, sharingEnabled, backgroundEnabled, appActive]);

  const syncRef = useRef<(() => Promise<void>) | null>(null);
  syncRef.current = sync;
  useEffect(() => {
    sync();
  }, [sync]);

  // Presence heartbeat + flush offline queue while the app is open.
  useEffect(() => {
    if (!client || !session || !appActive) return;
    const beat = async () => {
      await client.rpc('heartbeat').then(() => {}, () => {});
      await reportLocations([]).catch(() => {});
      setPending(await pendingCount());
    };
    beat();
    const t = setInterval(beat, 60_000);
    return () => clearInterval(t);
  }, [client, session, appActive, online]);

  const value: SharingState = {
    permissions,
    sharingEnabled,
    backgroundEnabled,
    backgroundRunning,
    online,
    pending,
    myFix,
    refreshPermissions,
    askForeground: async () => {
      const ok = await requestForeground();
      await refreshPermissions();
      return ok;
    },
    setSharing: async (on) => {
      if (!client) return;
      const { error } = await client.rpc('set_sharing', { enabled: on });
      if (error) throw new Error(friendlyError(error));
      if (!on) {
        await stopBackgroundUpdates().catch(() => {});
        stopForegroundWatch();
      }
    },
    setBackground: async (on) => {
      if (on) {
        let p = await refreshPermissions();
        if (p.foreground !== 'granted') {
          await requestForeground();
          p = await refreshPermissions();
          if (p.foreground !== 'granted') return false;
        }
        if (p.background !== 'granted') {
          await requestBackground();
          p = await refreshPermissions();
          if (p.background !== 'granted') return false;
        }
      }
      await setLocationPrefs({ backgroundEnabled: on });
      setBackgroundEnabled(on);
      return true;
    },
    openSettings: () => {
      Linking.openSettings().catch(() => {});
    },
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// A display-only watcher (no reporting) so the user's own dot moves smoothly
// while the background service handles uploads at a battery-friendly rate.
let displayWatcher: { remove: () => void } | null = null;
let displayListenerAdded = false;
async function startForegroundWatchForDisplay(cb: (l: LocationObject) => void) {
  if (displayWatcher) return;
  displayWatcher = await Location.watchPositionAsync(
    { accuracy: Location.Accuracy.Balanced, timeInterval: 15_000, distanceInterval: 15 },
    cb,
  );
  if (!displayListenerAdded) {
    displayListenerAdded = true;
    AppState.addEventListener('change', (s) => {
      if (s !== 'active') {
        displayWatcher?.remove();
        displayWatcher = null;
      }
    });
  }
}

export function useSharing(): SharingState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSharing outside SharingProvider');
  return v;
}
