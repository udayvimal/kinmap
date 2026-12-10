import AsyncStorage from '@react-native-async-storage/async-storage';
import type { RealtimeChannel } from '@supabase/supabase-js';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as Haptics from 'expo-haptics';
import { memberStatus } from '../lib/format';
import { CHANNEL_SOS, notifyOnce } from '../lib/notifications';
import { friendlyError } from '../lib/supabase';
import type { Family, FamilyMemberRow, LiveLocation, Member, Profile, SosAlert } from '../lib/types';
import { useAuth } from './AuthProvider';

const ACTIVE_KEY = 'kinmap.activeFamily';
const CACHE_PREFIX = 'kinmap.cache.';

type FamilyState = {
  loading: boolean;
  loaded: boolean;
  error: string | null;
  families: Family[];
  roles: Record<string, 'admin' | 'member'>;
  activeFamily: Family | null;
  isAdmin: boolean;
  members: Member[];
  me: Member | null;
  activeSos: SosAlert[];
  setActiveFamily: (id: string) => Promise<void>;
  refresh: () => Promise<void>;
  createFamily: (name: string) => Promise<Family>;
  joinFamily: (code: string) => Promise<Family>;
  leaveFamily: (id: string) => Promise<void>;
  removeMember: (userId: string) => Promise<void>;
  setRole: (userId: string, role: 'admin' | 'member') => Promise<void>;
  regenerateCode: () => Promise<string>;
  renameFamily: (name: string) => Promise<void>;
  raiseSos: (fix: { lat: number; lng: number; accuracy: number | null } | null, message: string) => Promise<SosAlert>;
  resolveSos: (id: string) => Promise<void>;
};

const Ctx = createContext<FamilyState | null>(null);

export function FamilyProvider({ children }: { children: React.ReactNode }) {
  const { client, session } = useAuth();
  const myId = session?.user.id ?? null;

  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [families, setFamilies] = useState<Family[]>([]);
  const [roles, setRoles] = useState<Record<string, 'admin' | 'member'>>({});
  const [activeId, setActiveId] = useState<string | null>(null);
  const [memberRows, setMemberRows] = useState<FamilyMemberRow[]>([]);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [locations, setLocations] = useState<Record<string, LiveLocation>>({});
  const [sos, setSos] = useState<SosAlert[]>([]);
  const [tick, setTick] = useState(0);

  const activeRef = useRef<string | null>(null);
  activeRef.current = activeId;
  const memberIdsRef = useRef<Set<string>>(new Set());
  memberIdsRef.current = new Set(memberRows.map((m) => m.user_id));
  const lowBatteryNotified = useRef<Set<string>>(new Set());

  // ---------------------------------------------------------------- loading
  const loadFamilies = useCallback(async () => {
    if (!client || !myId) return null;
    const [{ data: fams, error: e1 }, { data: mine, error: e2 }] = await Promise.all([
      client.from('families').select('*').order('created_at'),
      client.from('family_members').select('family_id, role').eq('user_id', myId),
    ]);
    let list: Family[];
    const r: Record<string, 'admin' | 'member'> = {};
    if (e1 || e2) {
      // Offline: fall back to the last list we saw so the app still opens normally.
      const cached = await AsyncStorage.getItem(`${CACHE_PREFIX}families.${myId}`);
      if (!cached) throw e1 ?? e2;
      const parsed = JSON.parse(cached) as { list: Family[]; roles: Record<string, 'admin' | 'member'> };
      list = parsed.list;
      Object.assign(r, parsed.roles);
      setError(friendlyError(e1 ?? e2));
    } else {
      list = (fams ?? []) as Family[];
      (mine ?? []).forEach((m: any) => (r[m.family_id] = m.role));
      AsyncStorage.setItem(`${CACHE_PREFIX}families.${myId}`, JSON.stringify({ list, roles: r })).catch(() => {});
    }
    setFamilies(list);
    setRoles(r);
    const stored = await AsyncStorage.getItem(ACTIVE_KEY);
    const chosen = list.find((f) => f.id === stored)?.id ?? list[0]?.id ?? null;
    setActiveId(chosen);
    if (chosen) await AsyncStorage.setItem(ACTIVE_KEY, chosen);
    return chosen;
  }, [client, myId]);

  const loadMembers = useCallback(
    async (familyId: string | null) => {
      if (!client || !familyId) {
        setMemberRows([]);
        setSos([]);
        return;
      }
      const { data: rows, error: e1 } = await client
        .from('family_members')
        .select('*')
        .eq('family_id', familyId)
        .order('joined_at');
      if (e1) {
        const cached = await AsyncStorage.getItem(`${CACHE_PREFIX}members.${familyId}`);
        if (!cached) throw e1;
        const snap = JSON.parse(cached);
        setMemberRows(snap.rows);
        setProfiles(snap.profiles);
        setLocations(snap.locations);
        setSos(snap.sos ?? []);
        return; // showing last known locations until we're back online
      }
      const ids = (rows ?? []).map((r: any) => r.user_id);
      const [{ data: profs, error: e2 }, { data: locs, error: e3 }, { data: alerts, error: e4 }] = await Promise.all([
        client.from('profiles').select('id, display_name, avatar_color, phone, last_seen').in('id', ids),
        client.from('live_locations').select('*').in('user_id', ids),
        client
          .from('sos_alerts')
          .select('*')
          .eq('family_id', familyId)
          .is('resolved_at', null)
          .gt('created_at', new Date(Date.now() - 24 * 3600_000).toISOString())
          .order('created_at', { ascending: false }),
      ]);
      if (e2 || e3 || e4) throw e2 ?? e3 ?? e4;
      setMemberRows((rows ?? []) as FamilyMemberRow[]);
      const p: Record<string, Profile> = {};
      (profs ?? []).forEach((x: any) => (p[x.id] = x));
      setProfiles(p);
      const l: Record<string, LiveLocation> = {};
      (locs ?? []).forEach((x: any) => (l[x.user_id] = x));
      setLocations(l);
      setSos((alerts ?? []) as SosAlert[]);
      AsyncStorage.setItem(
        `${CACHE_PREFIX}members.${familyId}`,
        JSON.stringify({ rows: rows ?? [], profiles: p, locations: l, sos: alerts ?? [] }),
      ).catch(() => {});
    },
    [client],
  );

  const refresh = useCallback(async () => {
    if (!client || !myId) return;
    setLoading(true);
    try {
      setError(null);
      const chosen = await loadFamilies();
      await loadMembers(chosen);
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setLoading(false);
      setLoaded(true);
    }
  }, [client, myId, loadFamilies, loadMembers]);

  // Reset everything on sign-out / account switch.
  useEffect(() => {
    setFamilies([]);
    setRoles({});
    setActiveId(null);
    setMemberRows([]);
    setProfiles({});
    setLocations({});
    setSos([]);
    setLoaded(false);
    if (myId) refresh();
  }, [myId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Refresh when returning to the foreground (realtime may have been paused).
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active' && myId) refresh();
    });
    return () => sub.remove();
  }, [refresh, myId]);

  // Re-evaluate online/offline labels every 30 s.
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 30_000);
    return () => clearInterval(t);
  }, []);

  // ---------------------------------------------------------------- realtime
  useEffect(() => {
    if (!client || !myId) return;
    let channel: RealtimeChannel | null = client
      .channel(`kinmap-${myId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'live_locations' }, (payload) => {
        const row = payload.new as LiveLocation;
        if (!row?.user_id || !memberIdsRef.current.has(row.user_id)) return;
        setLocations((cur) => ({ ...cur, [row.user_id]: row }));
      })
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'profiles' }, (payload) => {
        const row = payload.new as Profile;
        if (!row?.id || !memberIdsRef.current.has(row.id)) return;
        setProfiles((cur) => ({ ...cur, [row.id]: { ...cur[row.id], ...row } }));
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'family_members' }, async (payload) => {
        const row = (payload.new ?? {}) as Partial<FamilyMemberRow>;
        if (payload.eventType === 'INSERT' && row.user_id && row.user_id !== myId && row.family_id) {
          const { data } = await client.from('profiles').select('display_name').eq('id', row.user_id).maybeSingle();
          const fam = families.find((f) => f.id === row.family_id);
          notifyOnce(
            `join:${row.family_id}:${row.user_id}`,
            `${data?.display_name ?? 'Someone'} joined ${fam?.name ?? 'your family'}`,
            'They can now see family members who share their location.',
          );
        }
        refresh();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sos_alerts' }, async (payload) => {
        const row = payload.new as SosAlert;
        if (!row?.id) return;
        if (row.family_id === activeRef.current) {
          setSos((cur) => {
            const others = cur.filter((a) => a.id !== row.id);
            return row.resolved_at ? others : [row, ...others];
          });
        }
        if (payload.eventType === 'INSERT' && row.user_id !== myId) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
          const { data } = await client.from('profiles').select('display_name').eq('id', row.user_id).maybeSingle();
          notifyOnce(
            `sos:${row.id}`,
            `🚨 SOS from ${data?.display_name ?? 'a family member'}`,
            row.message ? `"${row.message}" – tap to see their location` : 'They need help. Tap to see their location.',
            CHANNEL_SOS,
            { type: 'sos', userId: row.user_id, alertId: row.id },
          );
        }
      })
      .subscribe();
    return () => {
      if (channel) client.removeChannel(channel);
      channel = null;
    };
    // families is only used for the notification text
  }, [client, myId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load members when the active family changes.
  useEffect(() => {
    loadMembers(activeId).catch((e) => setError(friendlyError(e)));
  }, [activeId, loadMembers]);

  // ---------------------------------------------------------------- derived
  const members = useMemo<Member[]>(() => {
    const now = Date.now();
    return memberRows
      .filter((r) => profiles[r.user_id])
      .map((r) => {
        const profile = profiles[r.user_id];
        const location = locations[r.user_id] ?? null;
        return {
          userId: r.user_id,
          role: r.role,
          profile,
          location,
          isMe: r.user_id === myId,
          status: memberStatus(profile, location, now),
          activeSos: sos.find((a) => a.user_id === r.user_id && !a.resolved_at) ?? null,
        };
      })
      .sort((a, b) => (a.isMe === b.isMe ? a.profile.display_name.localeCompare(b.profile.display_name) : a.isMe ? -1 : 1));
  }, [memberRows, profiles, locations, sos, myId, tick]);

  // Low-battery heads-up for other members (once per drop below 15 %).
  useEffect(() => {
    for (const m of members) {
      const b = m.location?.battery;
      if (m.isMe || b == null) continue;
      if (b <= 0.15 && !m.location?.is_charging) {
        if (!lowBatteryNotified.current.has(m.userId)) {
          lowBatteryNotified.current.add(m.userId);
          notifyOnce(
            `battery:${m.userId}:${new Date().toDateString()}`,
            `${m.profile.display_name}'s battery is low`,
            `${Math.round(b * 100)}% left – their location may stop updating soon.`,
          );
        }
      } else if (b > 0.25) {
        lowBatteryNotified.current.delete(m.userId);
      }
    }
  }, [members]);

  const activeFamily = families.find((f) => f.id === activeId) ?? null;

  // ---------------------------------------------------------------- actions
  const rpc = useCallback(
    async <T,>(fn: string, args: Record<string, unknown> = {}): Promise<T> => {
      if (!client) throw new Error('Backend not configured');
      const { data, error: err } = await client.rpc(fn, args);
      if (err) throw new Error(friendlyError(err));
      return data as T;
    },
    [client],
  );

  const value: FamilyState = {
    loading,
    loaded,
    error,
    families,
    roles,
    activeFamily,
    isAdmin: activeId ? roles[activeId] === 'admin' : false,
    members,
    me: members.find((m) => m.isMe) ?? null,
    activeSos: sos.filter((a) => !a.resolved_at),
    setActiveFamily: async (id) => {
      await AsyncStorage.setItem(ACTIVE_KEY, id);
      setActiveId(id);
    },
    refresh,
    createFamily: async (name) => {
      const fam = await rpc<Family>('create_family', { family_name: name });
      await AsyncStorage.setItem(ACTIVE_KEY, fam.id);
      await refresh();
      return fam;
    },
    joinFamily: async (code) => {
      const fam = await rpc<Family>('join_family', { code });
      await AsyncStorage.setItem(ACTIVE_KEY, fam.id);
      await refresh();
      return fam;
    },
    leaveFamily: async (id) => {
      await rpc('leave_family', { fid: id });
      await AsyncStorage.removeItem(ACTIVE_KEY);
      await refresh();
    },
    removeMember: async (userId) => {
      await rpc('remove_member', { fid: activeId, member: userId });
      await loadMembers(activeId);
    },
    setRole: async (userId, role) => {
      await rpc('set_member_role', { fid: activeId, member: userId, new_role: role });
      await refresh();
    },
    regenerateCode: async () => {
      const code = await rpc<string>('regenerate_invite_code', { fid: activeId });
      setFamilies((cur) => cur.map((f) => (f.id === activeId ? { ...f, invite_code: code } : f)));
      return code;
    },
    renameFamily: async (name) => {
      if (!client || !activeId) return;
      const { error: err } = await client.from('families').update({ name: name.trim() }).eq('id', activeId);
      if (err) throw new Error(friendlyError(err));
      setFamilies((cur) => cur.map((f) => (f.id === activeId ? { ...f, name: name.trim() } : f)));
    },
    raiseSos: async (fix, message) => {
      if (!activeId || families.length === 0) throw new Error('Join a family first');
      // Alert every family you belong to, active family first.
      const order = [activeId, ...families.map((f) => f.id).filter((id) => id !== activeId)];
      const results = await Promise.allSettled(
        order.map((fid) =>
          rpc<SosAlert>('raise_sos', {
            fid,
            p_lat: fix?.lat ?? null,
            p_lng: fix?.lng ?? null,
            p_accuracy: fix?.accuracy ?? null,
            p_message: message,
          }),
        ),
      );
      const first = results[0];
      if (first.status === 'rejected') throw first.reason;
      const alert = first.value;
      setSos((cur) => [alert, ...cur.filter((a) => a.id !== alert.id)]);
      return alert;
    },
    resolveSos: async (id) => {
      const target = sos.find((a) => a.id === id);
      await rpc('resolve_sos', { alert_id: id });
      setSos((cur) => cur.filter((a) => a.id !== id));
      // Resolving your own SOS also resolves the copies sent to your other families.
      if (client && target && target.user_id === myId) {
        await client
          .from('sos_alerts')
          .select('id')
          .eq('user_id', myId)
          .is('resolved_at', null)
          .then(({ data }) => Promise.all((data ?? []).map((a: any) => client.rpc('resolve_sos', { alert_id: a.id }))))
          .then(() => {}, () => {});
      }
    },
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useFamily(): FamilyState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useFamily outside FamilyProvider');
  return v;
}
