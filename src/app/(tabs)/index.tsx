import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useMemo, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FamilyMap, type MapHandle } from '../../components/FamilyMap';
import { FamilySwitcher } from '../../components/FamilySwitcher';
import { MemberRow } from '../../components/MemberRow';
import { Banner } from '../../components/ui';
import { timeAgo } from '../../lib/format';
import { colors, font, radius, shadow, space } from '../../lib/theme';
import { useFamily } from '../../providers/FamilyProvider';
import { useSharing } from '../../providers/SharingProvider';

export default function MapScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const map = useRef<MapHandle>(null);
  const { members, me, activeSos, refresh, loading } = useFamily();
  const { myFix, online, permissions, sharingEnabled, pending } = useSharing();
  const [selected, setSelected] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(true);

  const myPos = useMemo(() => {
    if (myFix) return { lat: myFix.coords.latitude, lng: myFix.coords.longitude, accuracy: myFix.coords.accuracy ?? null };
    if (me?.location?.lat != null && me.location.lng != null)
      return { lat: me.location.lat, lng: me.location.lng, accuracy: me.location.accuracy };
    return null;
  }, [myFix, me?.location?.lat, me?.location?.lng, me?.location?.accuracy]);

  const otherSos = activeSos.filter((a) => a.user_id !== me?.userId);
  const mySos = activeSos.find((a) => a.user_id === me?.userId);
  const nameOf = (id: string) => members.find((m) => m.userId === id)?.profile.display_name ?? 'A family member';

  const focusMember = (id: string) => {
    const m = members.find((x) => x.userId === id);
    setSelected(id);
    if (m?.location?.lat != null && m.location.lng != null && m.location.sharing_enabled) {
      map.current?.focus(m.location.lat, m.location.lng, 16);
    }
  };

  const locationOff = permissions && (permissions.foreground !== 'granted' || !permissions.servicesEnabled);

  return (
    <View style={{ flex: 1 }}>
      <FamilyMap
        ref={map}
        members={myFix ? members.filter((m) => !m.isMe) : members}
        myFix={myPos}
        selectedId={selected}
        onSelect={focusMember}
        onMapTap={() => setSelected(null)}
      />

      {/* Top overlay */}
      <View style={[styles.top, { paddingTop: insets.top + 8 }]} pointerEvents="box-none">
        <View style={styles.topRow} pointerEvents="box-none">
          <FamilySwitcher />
          {!online && (
            <View style={styles.offline}>
              <Ionicons name="cloud-offline" size={16} color="#92400E" />
              <Text style={styles.offlineText}>Offline</Text>
            </View>
          )}
        </View>
        <View style={{ gap: 8, marginTop: 10 }} pointerEvents="box-none">
          {otherSos.map((a) => (
            <Banner
              key={a.id}
              tone="danger"
              icon="alert-circle"
              text={`${nameOf(a.user_id)} sent an SOS · ${timeAgo(a.created_at)}`}
              action="View"
              onPress={() => router.push({ pathname: '/member/[id]', params: { id: a.user_id } })}
            />
          ))}
          {mySos && (
            <Banner tone="danger" icon="radio" text="Your SOS is active. Family has been alerted." action="Manage" onPress={() => router.push('/sos')} />
          )}
          {!sharingEnabled && (
            <Banner tone="info" icon="pause-circle" text="Location sharing is paused" action="Resume" onPress={() => router.push('/settings')} />
          )}
          {sharingEnabled && locationOff && (
            <Banner
              tone="warning"
              icon="location"
              text={permissions?.servicesEnabled === false ? 'Turn on location services to share' : 'Allow location access to share'}
              action="Fix"
              onPress={() => router.push('/permissions')}
            />
          )}
          {online && pending > 0 && <Banner tone="info" icon="sync" text={`Uploading ${pending} saved location update(s)…`} />}
        </View>
      </View>

      {/* Floating controls */}
      <View style={[styles.fabs, { bottom: (expanded ? 300 : 96) + 12 }]} pointerEvents="box-none">
        <Pressable style={styles.fab} onPress={() => map.current?.fitAll()} accessibilityLabel="Show everyone">
          <Ionicons name="people-outline" size={21} color={colors.text} />
        </Pressable>
        <Pressable
          style={styles.fab}
          onPress={() => myPos && map.current?.focus(myPos.lat, myPos.lng, 16)}
          accessibilityLabel="My location"
        >
          <Ionicons name="locate" size={21} color={myPos ? colors.primary : colors.textFaint} />
        </Pressable>
        <Pressable style={[styles.fab, styles.sos]} onPress={() => router.push('/sos')} accessibilityLabel="SOS">
          <Text style={styles.sosText}>SOS</Text>
        </Pressable>
      </View>

      {/* Member sheet */}
      <View style={[styles.sheet, { height: expanded ? 300 : 96 }]}>
        <Pressable onPress={() => setExpanded((e) => !e)} style={styles.handleArea} hitSlop={6}>
          <View style={styles.handle} />
          <View style={styles.sheetHeader}>
            <Text style={font.h3}>Family</Text>
            <Text style={[font.small, { flex: 1, marginLeft: 8 }]}>
              {members.filter((m) => m.status === 'online').length} of {members.length} active
            </Text>
            <Ionicons name={expanded ? 'chevron-down' : 'chevron-up'} size={20} color={colors.textMuted} />
          </View>
        </Pressable>
        <ScrollView
          refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} colors={[colors.primary]} />}
          contentContainerStyle={{ paddingBottom: space.md }}
        >
          {members.map((m, i) => (
            <MemberRow
              key={m.userId}
              member={m}
              from={myPos}
              selected={selected === m.userId}
              last={i === members.length - 1}
              onPress={() => (selected === m.userId ? router.push({ pathname: '/member/[id]', params: { id: m.userId } }) : focusMember(m.userId))}
              onLongPress={() => router.push({ pathname: '/member/[id]', params: { id: m.userId } })}
            />
          ))}
          {members.length === 1 && (
            <Pressable onPress={() => router.push('/family')} style={styles.invite}>
              <Ionicons name="person-add" size={18} color={colors.primary} />
              <Text style={[font.bodyStrong, { color: colors.primary }]}>Invite your family</Text>
            </Pressable>
          )}
          {selected && (
            <Text style={[font.small, { textAlign: 'center', marginTop: space.sm }]}>Tap again for details</Text>
          )}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  top: { position: 'absolute', left: 0, right: 0, paddingHorizontal: space.lg },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  offline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.warningSoft,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
  },
  offlineText: { color: '#92400E', fontWeight: '700', fontSize: 13 },
  fabs: { position: 'absolute', right: space.lg, gap: 10, alignItems: 'center' },
  fab: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.float,
  },
  sos: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.danger, borderWidth: 4, borderColor: '#FECDD3' },
  sosText: { color: '#fff', fontWeight: '900', fontSize: 15, letterSpacing: 0.5 },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#fff',
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    ...shadow.float,
  },
  handleArea: { paddingTop: 8, paddingBottom: 6 },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.border, marginBottom: 8 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg },
  invite: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, padding: space.lg },
});
