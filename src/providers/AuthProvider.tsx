import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { loadServerConfig, saveServerConfig, type ServerConfig } from '../lib/config';
import { clearLocationQueue, stopBackgroundUpdates, stopForegroundWatch } from '../lib/location';
import { friendlyError, getSupabase } from '../lib/supabase';
import type { Profile } from '../lib/types';

const ONBOARDED_KEY = 'kinmap.onboarded';

type AuthState = {
  ready: boolean;
  client: SupabaseClient | null;
  config: ServerConfig | null;
  session: Session | null;
  profile: Profile | null;
  onboarded: boolean;
  completeOnboarding: () => Promise<void>;
  configure: (cfg: ServerConfig) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<{ needsConfirmation: boolean }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateProfile: (patch: Partial<Pick<Profile, 'display_name' | 'phone' | 'avatar_color'>>) => Promise<void>;
  deleteAccount: () => Promise<void>;
};

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [client, setClient] = useState<SupabaseClient | null>(null);
  const [config, setConfig] = useState<ServerConfig | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [onboarded, setOnboarded] = useState(false);
  const unsub = useRef<(() => void) | null>(null);

  const attach = useCallback(async () => {
    unsub.current?.();
    unsub.current = null;
    const cfg = await loadServerConfig();
    setConfig(cfg);
    const c = await getSupabase();
    setClient(c);
    if (!c) {
      setSession(null);
      return;
    }
    const { data } = await c.auth.getSession();
    setSession(data.session);
    const sub = c.auth.onAuthStateChange((_event, s) => setSession(s));
    unsub.current = () => sub.data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    (async () => {
      try {
        setOnboarded((await AsyncStorage.getItem(ONBOARDED_KEY)) === '1');
        await attach();
      } catch (e) {
        console.warn('init failed', e);
      } finally {
        setReady(true);
      }
    })();
    return () => unsub.current?.();
  }, [attach]);

  // Supabase recommends pausing token refresh while the app is backgrounded.
  useEffect(() => {
    if (!client) return;
    client.auth.startAutoRefresh();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') client.auth.startAutoRefresh();
      else client.auth.stopAutoRefresh();
    });
    return () => sub.remove();
  }, [client]);

  const refreshProfile = useCallback(async () => {
    if (!client || !session) {
      setProfile(null);
      return;
    }
    const { data, error } = await client
      .from('profiles')
      .select('id, display_name, avatar_color, phone, last_seen')
      .eq('id', session.user.id)
      .maybeSingle();
    if (!error && data) setProfile(data as Profile);
  }, [client, session]);

  useEffect(() => {
    refreshProfile();
  }, [refreshProfile]);

  const value = useMemo<AuthState>(
    () => ({
      ready,
      client,
      config,
      session,
      profile,
      onboarded,
      completeOnboarding: async () => {
        await AsyncStorage.setItem(ONBOARDED_KEY, '1');
        setOnboarded(true);
      },
      configure: async (cfg) => {
        await saveServerConfig(cfg);
        await attach();
      },
      signIn: async (email, password) => {
        if (!client) throw new Error('Backend not configured');
        const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw new Error(friendlyError(error));
      },
      signUp: async (name, email, password) => {
        if (!client) throw new Error('Backend not configured');
        const { data, error } = await client.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { display_name: name.trim() } },
        });
        if (error) throw new Error(friendlyError(error));
        // When "Confirm email" is enabled in Supabase, no session is returned yet.
        return { needsConfirmation: !data.session };
      },
      signOut: async () => {
        await stopBackgroundUpdates().catch(() => {});
        stopForegroundWatch();
        await clearLocationQueue();
        await client?.auth.signOut().catch(() => {});
        await AsyncStorage.multiRemove(['kinmap.activeFamily', 'kinmap.lastAlertCheck']);
        setProfile(null);
      },
      refreshProfile,
      updateProfile: async (patch) => {
        if (!client || !session) return;
        const { error } = await client.from('profiles').update(patch).eq('id', session.user.id);
        if (error) throw new Error(friendlyError(error));
        await refreshProfile();
      },
      deleteAccount: async () => {
        if (!client) return;
        await stopBackgroundUpdates().catch(() => {});
        stopForegroundWatch();
        const { error } = await client.rpc('delete_my_account');
        if (error) throw new Error(friendlyError(error));
        await clearLocationQueue();
        await client.auth.signOut({ scope: 'local' }).catch(() => {});
        await AsyncStorage.multiRemove(['kinmap.activeFamily', 'kinmap.lastAlertCheck', 'kinmap.locationPrefs']);
        setProfile(null);
      },
    }),
    [ready, client, config, session, profile, onboarded, attach, refreshProfile],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth outside AuthProvider');
  return v;
}
