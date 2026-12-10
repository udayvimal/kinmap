import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { batteryIcon, distanceMeters, formatDistance, statusColor, statusLabel, timeAgo } from '../lib/format';
import { colors, font, space } from '../lib/theme';
import type { Member } from '../lib/types';
import { Avatar } from './ui';

export function memberSubtitle(m: Member, from?: { lat: number; lng: number } | null): string {
  if (m.activeSos) return `SOS · ${timeAgo(m.activeSos.created_at)}`;
  if (m.status === 'paused') return 'Sharing paused';
  const loc = m.location;
  if (!loc || loc.lat == null || loc.lng == null) return m.status === 'online' ? 'Active now · waiting for location' : 'No location yet';
  const parts: string[] = [];
  parts.push(m.status === 'online' ? 'Active now' : `Seen ${timeAgo(m.profile.last_seen)}`);
  if (!m.isMe && from) parts.push(`${formatDistance(distanceMeters(from, { lat: loc.lat, lng: loc.lng }))} away`);
  else if (loc.recorded_at && m.status !== 'online') parts.push(`location ${timeAgo(loc.recorded_at)}`);
  return parts.join(' · ');
}

export function MemberRow({
  member,
  from,
  selected,
  onPress,
  onLongPress,
  right,
  last,
}: {
  member: Member;
  from?: { lat: number; lng: number } | null;
  selected?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  right?: React.ReactNode;
  last?: boolean;
}) {
  const b = member.location?.battery;
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [
        styles.row,
        !last && styles.border,
        selected && { backgroundColor: colors.primarySoft },
        pressed && { backgroundColor: '#F1F5F9' },
      ]}
    >
      <Avatar
        name={member.profile.display_name}
        color={member.profile.avatar_color}
        statusColor={member.activeSos ? colors.danger : statusColor[member.status]}
        ring={member.activeSos ? colors.danger : undefined}
      />
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={font.bodyStrong} numberOfLines={1}>
            {member.profile.display_name}
            {member.isMe ? ' (You)' : ''}
          </Text>
          {member.role === 'admin' && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>ADMIN</Text>
            </View>
          )}
        </View>
        <Text
          style={[font.small, { marginTop: 2 }, member.activeSos && { color: colors.danger, fontWeight: '700' }]}
          numberOfLines={1}
        >
          {memberSubtitle(member, from)}
        </Text>
      </View>
      {right ??
        (b != null ? (
          <View style={styles.battery}>
            <Ionicons
              name={batteryIcon(b, member.location?.is_charging ?? null)}
              size={18}
              color={b <= 0.15 && !member.location?.is_charging ? colors.danger : colors.textMuted}
            />
            <Text style={styles.batteryText}>{Math.round(b * 100)}%</Text>
          </View>
        ) : null)}
    </Pressable>
  );
}

export { statusLabel };

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 12 },
  border: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  badge: { backgroundColor: colors.primarySoft, borderRadius: 5, paddingHorizontal: 5, paddingVertical: 1 },
  badgeText: { fontSize: 9.5, fontWeight: '800', color: colors.primary, letterSpacing: 0.5 },
  battery: { alignItems: 'center', minWidth: 38 },
  batteryText: { fontSize: 11, color: colors.textMuted, fontWeight: '600' },
});
