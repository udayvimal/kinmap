import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card } from '../components/ui';
import { setFlag } from '../lib/flags';
import { notificationsGranted, requestNotificationPermission } from '../lib/notifications';
import { colors, font, space } from '../lib/theme';
import { useSharing } from '../providers/SharingProvider';

type Step = 'location' | 'background' | 'notifications';

/**
 * Prominent disclosure + permission flow. Google Play requires apps to explain
 * background location use *before* showing the system dialog.
 */
export default function Permissions() {
  const router = useRouter();
  const { permissions, askForeground, setBackground, refreshPermissions, openSettings } = useSharing();
  const [step, setStep] = useState<Step>('location');
  const [denied, setDenied] = useState(false);

  useEffect(() => {
    (async () => {
      const p = await refreshPermissions();
      if (p.foreground === 'granted') setStep(p.background === 'granted' ? 'notifications' : 'background');
    })();
  }, [refreshPermissions]);

  const finish = async () => {
    await setFlag('permissionsSeen', true);
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const content = {
    location: {
      icon: 'location' as const,
      tint: colors.primary,
      title: 'Share your location with your family',
      body:
        'Kinmap uses your location to show you on your family’s private map and to attach your position to SOS alerts. ' +
        'Only members of families you joined can see it, and you can pause sharing at any time.',
      bullets: ['Visible only to your family', 'Pause or stop whenever you want', 'Never sold or shared with advertisers'],
      cta: 'Allow location access',
    },
    background: {
      icon: 'navigate-circle' as const,
      tint: colors.accent,
      title: 'Keep your family updated when the app is closed',
      body:
        'Kinmap collects location data to enable live family location sharing and SOS even when the app is closed or not in use. ' +
        'A notification is always shown while this is active. On the next screen choose “Allow all the time”.',
      bullets: ['Updates about once a minute, or when you move', 'Battery-friendly accuracy', 'Turn off any time in Settings'],
      cta: 'Allow background location',
    },
    notifications: {
      icon: 'notifications' as const,
      tint: colors.danger,
      title: 'Get SOS alerts instantly',
      body: 'Allow notifications so you know right away when a family member needs help, joins your family or is running low on battery.',
      bullets: ['Emergency alerts with location', 'Family updates', 'No marketing messages'],
      cta: 'Allow notifications',
    },
  }[step];

  const next = async () => {
    setDenied(false);
    if (step === 'location') {
      const ok = await askForeground();
      if (!ok) return setDenied(true);
      setStep('background');
    } else if (step === 'background') {
      const ok = await setBackground(true);
      if (!ok) return setDenied(true);
      if (await notificationsGranted()) await finish();
      else setStep('notifications');
    } else {
      await requestNotificationPermission();
      await finish();
    }
  };

  const skip = async () => {
    setDenied(false);
    if (step === 'location') setStep('notifications');
    else if (step === 'background') {
      if (await notificationsGranted()) await finish();
      else setStep('notifications');
    } else await finish();
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: '#fff' }}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.progress}>
          {(['location', 'background', 'notifications'] as Step[]).map((s) => (
            <View key={s} style={[styles.bar, s === step && { backgroundColor: colors.primary }]} />
          ))}
        </View>
        <View style={[styles.icon, { backgroundColor: content.tint + '18' }]}>
          <Ionicons name={content.icon} size={44} color={content.tint} />
        </View>
        <Text style={[font.h1, { textAlign: 'center' }]}>{content.title}</Text>
        <Text style={[font.body, styles.body]}>{content.body}</Text>
        <Card style={{ padding: space.lg, marginTop: space.lg }}>
          {content.bullets.map((b) => (
            <View key={b} style={styles.bullet}>
              <Ionicons name="checkmark-circle" size={20} color={colors.success} />
              <Text style={font.body}>{b}</Text>
            </View>
          ))}
        </Card>
        {denied && (
          <Card style={{ padding: space.lg, marginTop: space.lg, backgroundColor: colors.warningSoft }}>
            <Text style={[font.bodyStrong, { color: '#92400E' }]}>Permission not granted</Text>
            <Text style={[font.small, { color: '#92400E', marginTop: 4 }]}>
              {step === 'background'
                ? 'Open Settings → Permissions → Location and choose “Allow all the time”.'
                : 'You can enable it from the app settings.'}
            </Text>
            <Button title="Open settings" variant="secondary" compact onPress={openSettings} style={{ marginTop: space.md, alignSelf: 'flex-start' }} />
          </Card>
        )}
        {permissions && !permissions.servicesEnabled && step !== 'notifications' && (
          <Text style={[font.small, { color: colors.danger, textAlign: 'center', marginTop: space.md }]}>
            Location services are turned off on this phone. Turn on Location in quick settings.
          </Text>
        )}
      </ScrollView>
      <View style={styles.footer}>
        <Button title={content.cta} onPress={next} />
        <Button title={step === 'background' ? 'Only while using the app' : 'Not now'} variant="ghost" onPress={skip} style={{ marginTop: 4 }} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.xl, paddingTop: space.xl },
  progress: { flexDirection: 'row', gap: 6, marginBottom: space.xxl },
  bar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.border },
  icon: { width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', marginBottom: space.xl },
  body: { color: colors.textMuted, textAlign: 'center', marginTop: space.md, lineHeight: 22 },
  bullet: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  footer: { padding: space.xl, paddingTop: space.sm },
});
