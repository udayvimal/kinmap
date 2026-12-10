import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FamilyMap, type MapHandle } from '../../components/FamilyMap';
import { Avatar, Banner, Card, Chip, EmptyState } from '../../components/ui';
import { distanceMeters, formatDistance, formatTime } from '../../lib/format';
import { friendlyError } from '../../lib/supabase';
import { colors, font, radius, space } from '../../lib/theme';
import type { HistoryPoint } from '../../lib/types';
import { useAuth } from '../../providers/AuthProvider';
import { useFamily } from '../../providers/FamilyProvider';

type Segment =
  | { kind: 'stop'; lat: number; lng: number; start: string; end: string; count: number }
  | { kind: 'move'; start: string; end: string; meters: number; lat: number; lng: number };

/** Groups raw points into "stayed here" and "moving" segments for the timeline. */
function summarise(points: HistoryPoint[]): Segment[] {
  const out: Segment[] = [];
  let i = 0;
  while (i < points.length) {
    const anchor = points[i];
    let j = i;
    while (j + 1 < points.length && distanceMeters(anchor, points[j + 1]) < 120) j++;
    const dur = new Date(points[j].recorded_at).getTime() - new Date(anchor.recorded_at).getTime();
    if (dur >= 5 * 60_000 || (j === i && points.length === 1)) {
      out.push({ kind: 'stop', lat: anchor.lat, lng: anchor.lng, start: anchor.recorded_at, end: points[j].recorded_at, count: j - i + 1 });
      i = j + 1;
    } else {
      // accumulate movement until the next stop candidate
      let meters = 0;
      let k = i;
      while (k + 1 < points.length) {
        const next = points[k + 1];
        meters += distanceMeters(points[k], next);
        k++;
        let m = k;
        while (m + 1 < points.length && distanceMeters(points[k], points[m + 1]) < 120) m++;
        if (new Date(points[m].recorded_at).getTime() - new Date(points[k].recorded_at).getTime() >= 5 * 60_000) break;
      }
      const last = out[out.length - 1];
      if (last?.kind === 'move') {
        last.end = points[k].recorded_at;
        last.meters += meters;
      } else {
        out.push({ kind: 'move', start: anchor.recorded_at, end: points[k].recorded_at, meters, lat: anchor.lat, lng: anchor.lng });
      }
      i = k === i ? i + 1 : k;
    }
  }
  return out;
}

function dayOptions() {
  const days: { label: string; start: Date }[] = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  for (let d = 0; d < 7; d++) {
    const start = new Date(today.getTime() - d * 86400_000);
    const label = d === 0 ? 'Today' : d === 1 ? 'Yesterday' : start.toLocaleDateString([], { weekday: 'short', day: 'numeric' });
    days.push({ label, start });
  }
  return days;
}

export default function HistoryScreen() {
  const { client } = useAuth();
  const { members, me } = useFamily();
  const map = useRef<MapHandle>(null);
  const days = useMemo(dayOptions, []);
  const params = useLocalSearchParams<{ user?: string }>();
  const [userId, setUserId] = useState<string | null>(params.user ?? null);
  useEffect(() => {
    if (params.user) setUserId(params.user);
  }, [params.user]);
  const [dayIdx, setDayIdx] = useState(0);
  const [points, setPoints] = useState<HistoryPoint[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const target = userId ?? me?.userId ?? members[0]?.userId ?? null;
  const member = members.find((m) => m.userId === target);

  useEffect(() => {
    if (!client || !target) return;
    let alive = true;
    (async () => {
      setLoading(true);
      setError(null);
      const start = days[dayIdx].start;
      const end = new Date(start.getTime() + 86400_000);
      const { data, error: err } = await client
        .from('location_history')
        .select('id, user_id, lat, lng, accuracy, speed, recorded_at')
        .eq('user_id', target)
        .gte('recorded_at', start.toISOString())
        .lt('recorded_at', end.toISOString())
        .order('recorded_at', { ascending: true })
        .limit(3000);
      if (!alive) return;
      setLoading(false);
      if (err) {
        setError(friendlyError(err));
        setPoints([]);
      } else setPoints((data ?? []) as HistoryPoint[]);
    })();
    return () => {
      alive = false;
    };
  }, [client, target, dayIdx, days]);

  const stats = useMemo(() => {
    if (!points || points.length === 0) return null;
    let meters = 0;
    for (let i = 1; i < points.length; i++) {
      const d = distanceMeters(points[i - 1], points[i]);
      if (d < 50_000) meters += d; // ignore GPS jumps
    }
    return { meters, first: points[0].recorded_at, last: points[points.length - 1].recorded_at, count: points.length };
  }, [points]);
  const segments = useMemo(() => (points ? summarise(points).reverse() : []), [points]);
  const path = useMemo(() => (points ? points.map((p) => ({ lat: p.lat, lng: p.lng })) : null), [points]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <View style={{ paddingHorizontal: space.lg, paddingTop: space.md }}>
        <Text style={font.h1}>History</Text>
        <Text style={[font.small, { marginTop: 2 }]}>Where your family has been over the last 7 days</Text>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.people}>
        {members.map((m) => (
          <Pressable key={m.userId} onPress={() => setUserId(m.userId)} style={[styles.person, m.userId === target && styles.personActive]}>
            <Avatar name={m.profile.display_name} color={m.profile.avatar_color} size={32} />
            <Text style={[styles.personName, m.userId === target && { color: colors.primary }]} numberOfLines={1}>
              {m.isMe ? 'You' : m.profile.display_name.split(' ')[0]}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: space.md }}>
        {days.map((d, i) => (
          <Chip key={d.label} label={d.label} active={i === dayIdx} onPress={() => setDayIdx(i)} />
        ))}
      </ScrollView>

      <View style={styles.mapWrap}>
        <FamilyMap ref={map} path={path} pathColor={member?.profile.avatar_color} />
        {loading && (
          <View style={styles.mapLoading}>
            <ActivityIndicator color={colors.primary} />
          </View>
        )}
      </View>

      {error && (
        <View style={{ paddingHorizontal: space.lg, marginTop: space.md }}>
          <Banner tone="danger" icon="alert-circle" text={error} />
        </View>
      )}

      {stats && (
        <View style={styles.stats}>
          <Stat icon="walk-outline" value={formatDistance(stats.meters)} label="travelled" />
          <Stat icon="time-outline" value={`${formatTime(stats.first)}–${formatTime(stats.last)}`} label="active" />
          <Stat icon="pin-outline" value={String(stats.count)} label="points" />
        </View>
      )}

      <FlatList
        data={segments}
        keyExtractor={(s, i) => `${s.kind}-${s.start}-${i}`}
        contentContainerStyle={{ paddingHorizontal: space.lg, paddingBottom: 30 }}
        ListEmptyComponent={
          !loading && points ? (
            <EmptyState
              icon="footsteps-outline"
              title="No history for this day"
              body={
                member?.status === 'paused'
                  ? `${member.profile.display_name} has paused location sharing.`
                  : 'Locations appear here as they are shared. History is kept for 30 days.'
              }
            />
          ) : undefined
        }
        renderItem={({ item, index }) => (
          <Pressable onPress={() => map.current?.focusPoint(item.lat, item.lng)} style={styles.seg}>
            <View style={styles.rail}>
              <View style={[styles.node, { backgroundColor: item.kind === 'stop' ? colors.primary : colors.accent }]}>
                <Ionicons name={item.kind === 'stop' ? 'location' : 'navigate'} size={13} color="#fff" />
              </View>
              {index < segments.length - 1 && <View style={styles.line} />}
            </View>
            <Card style={styles.segCard}>
              <Text style={font.bodyStrong}>{item.kind === 'stop' ? 'Stayed here' : `Moving · ${formatDistance(item.meters)}`}</Text>
              <Text style={[font.small, { marginTop: 2 }]}>
                {formatTime(item.start)}
                {item.end !== item.start ? ` – ${formatTime(item.end)}` : ''}
                {item.kind === 'stop' ? ` · ${Math.max(1, Math.round((new Date(item.end).getTime() - new Date(item.start).getTime()) / 60000))} min` : ''}
              </Text>
            </Card>
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

function Stat({ icon, value, label }: { icon: React.ComponentProps<typeof Ionicons>['name']; value: string; label: string }) {
  return (
    <View style={styles.stat}>
      <Ionicons name={icon} size={16} color={colors.primary} />
      <Text style={styles.statValue} numberOfLines={1}>
        {value}
      </Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  people: { paddingHorizontal: space.lg, paddingVertical: space.md, gap: 8 },
  person: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 4,
    paddingRight: 12,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: '#fff',
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  personActive: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  personName: { fontWeight: '700', color: colors.text, maxWidth: 90 },
  mapWrap: { height: 230, marginHorizontal: space.lg, borderRadius: radius.lg, overflow: 'hidden' },
  mapLoading: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(255,255,255,0.5)', alignItems: 'center', justifyContent: 'center' },
  stats: { flexDirection: 'row', gap: 8, paddingHorizontal: space.lg, marginTop: space.md, marginBottom: space.sm },
  stat: { flex: 1, backgroundColor: '#fff', borderRadius: radius.md, padding: 10, alignItems: 'flex-start' },
  statValue: { fontSize: 14.5, fontWeight: '800', color: colors.text, marginTop: 4 },
  statLabel: { fontSize: 11.5, color: colors.textMuted },
  seg: { flexDirection: 'row', gap: 10, minHeight: 64 },
  rail: { width: 26, alignItems: 'center', paddingTop: 14 },
  node: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  line: { flex: 1, width: 2, backgroundColor: colors.border, marginVertical: 2 },
  segCard: { flex: 1, padding: space.md, marginVertical: 5 },
});
