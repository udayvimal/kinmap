import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert, Modal, Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FamilySwitcher } from '../../components/FamilySwitcher';
import { MemberRow } from '../../components/MemberRow';
import { Button, Card, ListRow, SectionTitle, TextField } from '../../components/ui';
import { colors, font, radius, space } from '../../lib/theme';
import { useFamily } from '../../providers/FamilyProvider';
import { useSharing } from '../../providers/SharingProvider';

export default function FamilyScreen() {
  const router = useRouter();
  const { activeFamily, members, isAdmin, regenerateCode, leaveFamily, renameFamily, refresh, loading } = useFamily();
  const { myFix } = useSharing();
  const [copied, setCopied] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState('');

  if (!activeFamily) return null;
  const code = activeFamily.invite_code;
  const from = myFix ? { lat: myFix.coords.latitude, lng: myFix.coords.longitude } : null;

  const share = async () => {
    await Share.share({
      message:
        `Join our family "${activeFamily.name}" on Kinmap so we can share locations and SOS alerts.\n\n` +
        `1. Install Kinmap\n2. Create an account\n3. Tap "Join family" and enter code: ${code}`,
    });
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView
        contentContainerStyle={{ padding: space.lg, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} colors={[colors.primary]} />}
      >
        <View style={styles.headerRow}>
          <Text style={font.h1}>Family</Text>
          <FamilySwitcher light />
        </View>

        <Card style={styles.invite}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <Text style={styles.inviteLabel}>INVITE CODE</Text>
              <Text style={styles.code} selectable>
                {code}
              </Text>
            </View>
            <Pressable
              style={styles.copy}
              onPress={async () => {
                await Clipboard.setStringAsync(code);
                Haptics.selectionAsync().catch(() => {});
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              }}
              accessibilityLabel="Copy invite code"
            >
              <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={20} color="#fff" />
            </Pressable>
          </View>
          <Text style={styles.inviteHint}>Share this code with family members so they can join “{activeFamily.name}”.</Text>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: space.md }}>
            <Button title="Share invite" icon="share-social" variant="secondary" compact onPress={share} style={{ flex: 1 }} />
            {isAdmin && (
              <Button
                title="New code"
                icon="refresh"
                variant="secondary"
                compact
                onPress={() =>
                  Alert.alert('Reset invite code?', 'The current code will stop working. Existing members stay in the family.', [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Reset',
                      onPress: () => regenerateCode().catch((e) => Alert.alert('Could not reset', e.message)),
                    },
                  ])
                }
              />
            )}
          </View>
        </Card>

        <SectionTitle>{`Members · ${members.length}`}</SectionTitle>
        <Card style={{ overflow: 'hidden' }}>
          {members.map((m, i) => (
            <MemberRow
              key={m.userId}
              member={m}
              from={from}
              last={i === members.length - 1}
              onPress={() => router.push({ pathname: '/member/[id]', params: { id: m.userId } })}
            />
          ))}
        </Card>

        <SectionTitle>Manage</SectionTitle>
        <Card style={{ overflow: 'hidden' }}>
          {isAdmin && (
            <ListRow
              icon="create-outline"
              title="Rename family"
              subtitle={activeFamily.name}
              onPress={() => {
                setNewName(activeFamily.name);
                setRenaming(true);
              }}
            />
          )}
          <ListRow icon="add-circle-outline" title="Create or join another family" onPress={() => router.push('/family-setup')} />
          <ListRow
            icon="exit-outline"
            title="Leave family"
            danger
            last
            onPress={() =>
              Alert.alert(
                `Leave ${activeFamily.name}?`,
                'Members will no longer see your location, and you will no longer see theirs. You can rejoin with an invite code.',
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Leave',
                    style: 'destructive',
                    onPress: () => leaveFamily(activeFamily.id).catch((e) => Alert.alert('Could not leave', e.message)),
                  },
                ],
              )
            }
          />
        </Card>
      </ScrollView>

      <Modal visible={renaming} transparent animationType="fade" onRequestClose={() => setRenaming(false)}>
        <View style={styles.backdrop}>
          <Card style={{ padding: space.lg }}>
            <Text style={[font.h3, { marginBottom: space.md }]}>Rename family</Text>
            <TextField label="Family name" value={newName} onChangeText={setNewName} maxLength={40} autoFocus />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button title="Cancel" variant="secondary" style={{ flex: 1 }} onPress={() => setRenaming(false)} />
              <Button
                title="Save"
                style={{ flex: 1 }}
                disabled={!newName.trim()}
                onPress={async () => {
                  try {
                    await renameFamily(newName);
                    setRenaming(false);
                  } catch (e: any) {
                    Alert.alert('Could not rename', e.message);
                  }
                }}
              />
            </View>
          </Card>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.lg },
  invite: { backgroundColor: colors.primary, padding: space.lg },
  inviteLabel: { color: 'rgba(255,255,255,0.7)', fontSize: 11.5, fontWeight: '700', letterSpacing: 1 },
  code: { color: '#fff', fontSize: 34, fontWeight: '900', letterSpacing: 6, marginTop: 2 },
  copy: {
    width: 46,
    height: 46,
    borderRadius: radius.md,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  inviteHint: { color: 'rgba(255,255,255,0.85)', fontSize: 13.5, marginTop: 6, lineHeight: 19 },
  backdrop: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'center', padding: space.xl },
});
