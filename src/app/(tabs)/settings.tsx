import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar, Card, ListRow, SectionTitle } from '../../components/ui';
import { notificationsGranted, requestNotificationPermission } from '../../lib/notifications';
import { friendlyError } from '../../lib/supabase';
import { colors, font, space } from '../../lib/theme';
import { useAuth } from '../../providers/AuthProvider';
import { useFamily } from '../../providers/FamilyProvider';
import { useSharing } from '../../providers/SharingProvider';

export default function SettingsScreen() {
  const router = useRouter();
  const { profile, session, config, client, signOut, deleteAccount } = useAuth();
  const { refresh, families } = useFamily();
  const { sharingEnabled, setSharing, backgroundEnabled, setBackground, backgroundRunning, permissions, openSettings, refreshPermissions } =
    useSharing();
  const [notifOn, setNotifOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    notificationsGranted().then(setNotifOn);
  }, []);

  const fgGranted = permissions?.foreground === 'granted';
  const bgGranted = permissions?.background === 'granted';
  const permText = !permissions
    ? '…'
    : !permissions.servicesEnabled
      ? 'Location services are off'
      : bgGranted
        ? 'Allowed all the time'
        : fgGranted
          ? 'Allowed only while using the app'
          : 'Not allowed';

  const toggleSharing = async (on: boolean) => {
    setBusy('sharing');
    try {
      await setSharing(on);
      await refresh();
    } catch (e: any) {
      Alert.alert('Could not update sharing', e.message);
    } finally {
      setBusy(null);
    }
  };

  const toggleBackground = async (on: boolean) => {
    setBusy('bg');
    try {
      const ok = await setBackground(on);
      if (!ok)
        Alert.alert(
          'Permission needed',
          'To share while the app is closed, set Location permission to “Allow all the time”.',
          [
            { text: 'Not now', style: 'cancel' },
            { text: 'Open settings', onPress: openSettings },
          ],
        );
    } finally {
      setBusy(null);
      refreshPermissions();
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: 48 }}>
        <Text style={font.h1}>Settings</Text>

        <Card style={{ marginTop: space.lg }}>
          <Pressable style={styles.profile} onPress={() => router.push('/profile')}>
            <Avatar name={profile?.display_name ?? '?'} color={profile?.avatar_color ?? colors.primary} size={56} />
            <View style={{ flex: 1 }}>
              <Text style={font.h3}>{profile?.display_name ?? '…'}</Text>
              <Text style={font.small}>{session?.user.email}</Text>
            </View>
            <Text style={[font.bodyStrong, { color: colors.primary }]}>Edit</Text>
          </Pressable>
        </Card>

        <SectionTitle>Location sharing</SectionTitle>
        <Card style={{ overflow: 'hidden' }}>
          <ListRow
            icon={sharingEnabled ? 'location' : 'location-outline'}
            title="Share my location"
            subtitle={sharingEnabled ? `Visible to ${families.length > 1 ? 'your families' : 'your family'}` : 'Paused – family sees “Sharing paused”'}
            right={<Switch value={sharingEnabled} disabled={busy === 'sharing'} onValueChange={toggleSharing} trackColor={{ true: colors.primary }} />}
          />
          <ListRow
            icon="navigate-circle-outline"
            iconColor={colors.accent}
            title="Share when app is closed"
            subtitle={
              backgroundEnabled && bgGranted
                ? backgroundRunning
                  ? 'Running · updates about once a minute'
                  : sharingEnabled
                    ? 'Starting…'
                    : 'Will resume when sharing is on'
                : 'Only while the app is open'
            }
            right={
              <Switch
                value={backgroundEnabled && bgGranted}
                disabled={busy === 'bg' || !sharingEnabled}
                onValueChange={toggleBackground}
                trackColor={{ true: colors.primary }}
              />
            }
          />
          <ListRow icon="shield-checkmark-outline" iconColor={colors.success} title="Location permission" subtitle={permText} onPress={openSettings} last />
        </Card>

        <SectionTitle>Notifications</SectionTitle>
        <Card style={{ overflow: 'hidden' }}>
          <ListRow
            icon="notifications-outline"
            iconColor={colors.danger}
            title="SOS & family alerts"
            subtitle={notifOn ? 'On' : 'Off – you may miss emergency alerts'}
            last
            right={
              notifOn ? undefined : (
                <Pressable
                  onPress={async () => {
                    const ok = await requestNotificationPermission();
                    setNotifOn(ok);
                    if (!ok) openSettings();
                  }}
                >
                  <Text style={[font.bodyStrong, { color: colors.primary }]}>Turn on</Text>
                </Pressable>
              )
            }
            onPress={notifOn ? openSettings : undefined}
          />
        </Card>

        <SectionTitle>Privacy & data</SectionTitle>
        <Card style={{ overflow: 'hidden' }}>
          <ListRow
            icon="trash-bin-outline"
            title="Clear my location history"
            subtitle="Removes all your past locations"
            onPress={() =>
              Alert.alert('Clear history?', 'All of your stored location history will be permanently deleted.', [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Clear',
                  style: 'destructive',
                  onPress: async () => {
                    if (!client || !session) return;
                    const { error } = await client.from('location_history').delete().eq('user_id', session.user.id);
                    Alert.alert(error ? 'Could not clear history' : 'History cleared', error ? friendlyError(error) : undefined);
                  },
                },
              ])
            }
          />
          <ListRow
            icon="server-outline"
            title="Server"
            subtitle={config ? config.url.replace(/^https?:\/\//, '') : 'Not configured'}
            onPress={() => router.push('/server-setup')}
            last
          />
        </Card>

        <SectionTitle>Account</SectionTitle>
        <Card style={{ overflow: 'hidden' }}>
          <ListRow
            icon="log-out-outline"
            title="Sign out"
            onPress={() =>
              Alert.alert('Sign out?', 'Location sharing from this phone will stop until you sign in again.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Sign out', onPress: signOut },
              ])
            }
          />
          <ListRow
            icon="person-remove-outline"
            title="Delete account"
            danger
            last
            onPress={() =>
              Alert.alert(
                'Delete your account?',
                'This permanently deletes your profile, location history and SOS alerts, and removes you from all families. This cannot be undone.',
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: () => deleteAccount().catch((e) => Alert.alert('Could not delete account', e.message)),
                  },
                ],
              )
            }
          />
        </Card>

        <Text style={styles.footer}>
          Kinmap {Constants.expoConfig?.version ?? ''} · Open-source family safety{'\n'}Map data © OpenStreetMap contributors
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  profile: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg },
  footer: { ...font.small, textAlign: 'center', marginTop: space.xxl, color: colors.textFaint, lineHeight: 19 },
});
