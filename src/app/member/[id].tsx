import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, Linking, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FamilyMap } from '../../components/FamilyMap';
import { Avatar, Button, Card, EmptyState, ListRow, SectionTitle } from '../../components/ui';
import { distanceMeters, formatDistance, statusColor, statusLabel, timeAgo } from '../../lib/format';
import { colors, font, radius, space } from '../../lib/theme';
import { useFamily } from '../../providers/FamilyProvider';
import { useSharing } from '../../providers/SharingProvider';

export default function MemberDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { members, isAdmin, removeMember, setRole, resolveSos } = useFamily();
  const { myFix } = useSharing();
  const m = members.find((x) => x.userId === id);
  const [address, setAddress] = useState<string | null>(null);

  const lat = m?.location?.lat ?? null;
  const lng = m?.location?.lng ?? null;
  const sos = m?.activeSos ?? null;
  const pinLat = lat ?? sos?.lat ?? null;
  const pinLng = lng ?? sos?.lng ?? null;

  useEffect(() => {
    if (pinLat == null || pinLng == null) return setAddress(null);
    let alive = true;
    Location.reverseGeocodeAsync({ latitude: pinLat, longitude: pinLng })
      .then((r) => {
        const a = r[0];
        if (!alive || !a) return;
        const line = [a.name !== a.street ? a.name : null, a.street, a.district ?? a.subregion, a.city]
          .filter((x, i, arr) => x && arr.indexOf(x) === i)
          .slice(0, 3)
          .join(', ');
        setAddress(line || null);
      })
      .catch(() => alive && setAddress(null));
    return () => {
      alive = false;
    };
  }, [pinLat, pinLng]);

  if (!m) {
    return <EmptyState icon="person-outline" title="Member not found" body="They may have left the family." />;
  }

  const name = m.profile.display_name;
  const loc = m.location;
  const from = myFix ? { lat: myFix.coords.latitude, lng: myFix.coords.longitude } : null;

  const navigate = () => {
    if (pinLat == null || pinLng == null) return;
    const label = encodeURIComponent(name);
    const url =
      Platform.OS === 'android'
        ? `geo:${pinLat},${pinLng}?q=${pinLat},${pinLng}(${label})`
        : `http://maps.apple.com/?daddr=${pinLat},${pinLng}`;
    Linking.openURL(url).catch(() =>
      Linking.openURL(`https://www.openstreetmap.org/?mlat=${pinLat}&mlon=${pinLng}#map=17/${pinLat}/${pinLng}`),
    );
  };

  return (
    <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ padding: space.lg, paddingBottom: 48 }}>
      <View style={styles.head}>
        <Avatar name={name} color={m.profile.avatar_color} size={72} ring={sos ? colors.danger : undefined} />
        <Text style={[font.h2, { marginTop: space.md }]}>
          {name}
          {m.isMe ? ' (You)' : ''}
        </Text>
        <View style={styles.statusPill}>
          <View style={[styles.statusDot, { backgroundColor: statusColor[m.status] }]} />
          <Text style={font.small}>
            {statusLabel[m.status]}
            {m.status !== 'online' && m.profile.last_seen ? ` · seen ${timeAgo(m.profile.last_seen)}` : ''}
          </Text>
        </View>
      </View>

      {sos && (
        <Card style={styles.sosCard}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Ionicons name="alert-circle" size={26} color="#fff" />
            <View style={{ flex: 1 }}>
              <Text style={[font.h3, { color: '#fff' }]}>{m.isMe ? 'Your SOS is active' : `${name} needs help`}</Text>
              <Text style={{ color: 'rgba(255,255,255,0.9)', marginTop: 2 }}>
                {sos.message ? `“${sos.message}” · ` : ''}
                {timeAgo(sos.created_at)}
              </Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: space.md }}>
            {!m.isMe && m.profile.phone && (
              <Button title="Call" icon="call" variant="secondary" compact style={{ flex: 1 }} onPress={() => Linking.openURL(`tel:${m.profile.phone}`)} />
            )}
            <Button
              title="Mark resolved"
              icon="checkmark-done"
              variant="secondary"
              compact
              style={{ flex: 1 }}
              onPress={() =>
                Alert.alert('Mark SOS as resolved?', `Only do this once you know ${m.isMe ? 'you are' : `${name} is`} safe.`, [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Resolved', onPress: () => resolveSos(sos.id).catch((e) => Alert.alert('Error', e.message)) },
                ])
              }
            />
          </View>
        </Card>
      )}

      {pinLat != null && pinLng != null ? (
        <View style={styles.mapWrap}>
          <FamilyMap
            members={[
              lat != null
                ? m
                : {
                    ...m,
                    location: {
                      user_id: m.userId,
                      lat: pinLat,
                      lng: pinLng,
                      accuracy: sos?.accuracy ?? null,
                      speed: null,
                      heading: null,
                      battery: null,
                      is_charging: null,
                      sharing_enabled: true,
                      recorded_at: sos?.created_at ?? null,
                      updated_at: sos?.created_at ?? new Date().toISOString(),
                    },
                  },
            ]}
            selectedId={m.userId} myFix={m.isMe ? null : from ? { ...from, accuracy: null } : null} />
        </View>
      ) : (
        <Card style={{ padding: space.lg, marginTop: space.lg }}>
          <Text style={font.bodyStrong}>{m.status === 'paused' ? 'Location sharing is paused' : 'No location shared yet'}</Text>
          <Text style={[font.small, { marginTop: 4 }]}>
            {m.status === 'paused'
              ? `${name} has chosen to pause sharing. You'll see them again when they resume.`
              : `${name}'s location will appear once their phone reports it.`}
          </Text>
        </Card>
      )}

      {pinLat != null && (
        <>
          <SectionTitle>Location</SectionTitle>
          <Card style={{ overflow: 'hidden' }}>
            <ListRow icon="location-outline" title={address ?? `${pinLat.toFixed(5)}, ${pinLng!.toFixed(5)}`} subtitle={address ? `${pinLat.toFixed(5)}, ${pinLng!.toFixed(5)}` : 'Coordinates'} />
            {loc?.recorded_at && <ListRow icon="time-outline" title={`Updated ${timeAgo(loc.recorded_at)}`} subtitle={new Date(loc.recorded_at).toLocaleString()} />}
            {loc?.accuracy != null && <ListRow icon="radio-outline" title={`Accurate to ~${Math.round(loc.accuracy)} m`} />}
            {loc?.speed != null && loc.speed > 1 && <ListRow icon="speedometer-outline" title={`Moving at ${Math.round(loc.speed * 3.6)} km/h`} />}
            {!m.isMe && from && <ListRow icon="navigate-outline" title={`${formatDistance(distanceMeters(from, { lat: pinLat, lng: pinLng! }))} from you`} />}
            {loc?.battery != null && (
              <ListRow
                icon={loc.is_charging ? 'battery-charging' : 'battery-half'}
                iconColor={loc.battery <= 0.15 ? colors.danger : colors.success}
                title={`Battery ${Math.round(loc.battery * 100)}%${loc.is_charging ? ' · charging' : ''}`}
                last
              />
            )}
          </Card>
        </>
      )}

      <View style={{ flexDirection: 'row', gap: 10, marginTop: space.lg }}>
        {pinLat != null && !m.isMe && <Button title="Directions" icon="navigate" style={{ flex: 1 }} onPress={navigate} />}
        {!m.isMe && !!m.profile.phone && !sos && (
          <Button title="Call" icon="call" variant="secondary" style={{ flex: 1 }} onPress={() => Linking.openURL(`tel:${m.profile.phone}`)} />
        )}
      </View>
      <Button
        title="View location history"
        icon="time-outline"
        variant="secondary"
        style={{ marginTop: 10 }}
        onPress={() => router.navigate({ pathname: '/history', params: { user: m.userId } })}
      />

      {isAdmin && !m.isMe && (
        <>
          <SectionTitle>Admin</SectionTitle>
          <Card style={{ overflow: 'hidden' }}>
            <ListRow
              icon="ribbon-outline"
              title={m.role === 'admin' ? 'Remove admin rights' : 'Make admin'}
              subtitle="Admins can invite, rename and remove members"
              onPress={() => setRole(m.userId, m.role === 'admin' ? 'member' : 'admin').catch((e) => Alert.alert('Error', e.message))}
            />
            <ListRow
              icon="person-remove-outline"
              title="Remove from family"
              danger
              last
              onPress={() =>
                Alert.alert(`Remove ${name}?`, 'They will no longer see the family or share their location with it.', [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Remove',
                    style: 'destructive',
                    onPress: async () => {
                      try {
                        await removeMember(m.userId);
                        router.back();
                      } catch (e: any) {
                        Alert.alert('Error', e.message);
                      }
                    },
                  },
                ])
              }
            />
          </Card>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  head: { alignItems: 'center', marginBottom: space.lg },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
    backgroundColor: '#fff',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  sosCard: { backgroundColor: colors.danger, padding: space.lg, marginBottom: space.md },
  mapWrap: { height: 220, borderRadius: radius.lg, overflow: 'hidden', marginTop: space.sm },
});
