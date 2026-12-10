import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, font, radius, shadow, space } from '../lib/theme';
import { useFamily } from '../providers/FamilyProvider';

export function FamilySwitcher({ light }: { light?: boolean }) {
  const { families, activeFamily, setActiveFamily, members } = useFamily();
  const [open, setOpen] = useState(false);
  const router = useRouter();

  return (
    <>
      <Pressable onPress={() => setOpen(true)} style={[styles.pill, light && styles.pillLight]} accessibilityLabel="Switch family">
        <View style={styles.dot}>
          <Ionicons name="home" size={13} color="#fff" />
        </View>
        <View style={{ maxWidth: 190 }}>
          <Text style={styles.name} numberOfLines={1}>
            {activeFamily?.name ?? 'No family'}
          </Text>
          <Text style={styles.sub}>{members.length} {members.length === 1 ? 'member' : 'members'}</Text>
        </View>
        <Ionicons name="chevron-down" size={16} color={colors.textMuted} />
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)}>
          <Pressable style={styles.sheet}>
            <Text style={[font.h3, { marginBottom: space.md }]}>Your families</Text>
            <ScrollView style={{ maxHeight: 380 }}>
            {families.map((f) => (
              <Pressable
                key={f.id}
                style={styles.row}
                onPress={async () => {
                  await setActiveFamily(f.id);
                  setOpen(false);
                }}
              >
                <View style={[styles.rowIcon, f.id === activeFamily?.id && { backgroundColor: colors.primary }]}>
                  <Ionicons name="home" size={16} color={f.id === activeFamily?.id ? '#fff' : colors.primary} />
                </View>
                <Text style={[font.bodyStrong, { flex: 1 }]}>{f.name}</Text>
                {f.id === activeFamily?.id && <Ionicons name="checkmark" size={20} color={colors.primary} />}
              </Pressable>
            ))}
            </ScrollView>
            {(

              <Pressable
                style={styles.row}
                onPress={() => {
                  setOpen(false);
                  router.push('/family-setup');
                }}
              >
                <View style={[styles.rowIcon, { backgroundColor: colors.bg }]}>
                  <Ionicons name="add" size={18} color={colors.textMuted} />
                </View>
                <Text style={[font.bodyStrong, { color: colors.textMuted }]}>Create or join another family</Text>
              </Pressable>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#fff',
    paddingLeft: 8,
    paddingRight: 14,
    paddingVertical: 7,
    borderRadius: radius.pill,
    ...shadow.float,
  },
  pillLight: { ...shadow.card },
  dot: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 15, fontWeight: '700', color: colors.text },
  sub: { fontSize: 11.5, color: colors.textMuted, marginTop: -1 },
  backdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-start', paddingTop: 90, paddingHorizontal: space.lg },
  sheet: { backgroundColor: '#fff', borderRadius: radius.lg, padding: space.lg, ...shadow.float },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 10 },
  rowIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
});
