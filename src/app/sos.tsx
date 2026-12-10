import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import React, { useRef, useState } from 'react';
import { Alert, Animated, Easing, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Banner, Button, Chip } from '../components/ui';
import { timeAgo } from '../lib/format';
import { getBestCurrentFix } from '../lib/location';
import { colors, font, space } from '../lib/theme';
import { useFamily } from '../providers/FamilyProvider';
import { useSharing } from '../providers/SharingProvider';

const HOLD_MS = 3000;
const EMERGENCY_NUMBER = '112'; // India & EU; 911 also redirects to 112 on most Android phones
const MESSAGES = ['I need help', 'Call me now', "I'm in danger", 'Medical emergency', 'My vehicle broke down'];

export default function SosScreen() {
  const router = useRouter();
  const { me, members, activeSos, raiseSos, resolveSos, activeFamily } = useFamily();
  const { online } = useSharing();
  const [message, setMessage] = useState(MESSAGES[0]);
  const [sending, setSending] = useState(false);
  const [lastFix, setLastFix] = useState<{ lat: number; lng: number } | null>(null);
  const progress = useRef(new Animated.Value(0)).current;
  const anim = useRef<Animated.CompositeAnimation | null>(null);

  const mine = activeSos.find((a) => a.user_id === me?.userId) ?? null;
  const others = members.filter((m) => !m.isMe);
  const phones = others.map((m) => m.profile.phone).filter((p): p is string => !!p);

  const send = async () => {
    setSending(true);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    try {
      const fix = await getBestCurrentFix();
      const pos = fix ? { lat: fix.coords.latitude, lng: fix.coords.longitude, accuracy: fix.coords.accuracy ?? null } : null;
      if (pos) setLastFix(pos);
      await raiseSos(pos, message);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (e: any) {
      Alert.alert('SOS could not be sent', `${e.message}\n\nCall ${EMERGENCY_NUMBER} or text your family directly.`);
    } finally {
      setSending(false);
      progress.setValue(0);
    }
  };

  const pressIn = () => {
    if (sending) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    anim.current = Animated.timing(progress, { toValue: 1, duration: HOLD_MS, easing: Easing.linear, useNativeDriver: true });
    anim.current.start(({ finished }) => {
      if (finished) send();
    });
  };
  const pressOut = () => {
    if (sending) return;
    anim.current?.stop();
    Animated.timing(progress, { toValue: 0, duration: 200, useNativeDriver: true }).start();
  };

  const smsFamily = () => {
    const where = lastFix ?? (me?.location?.lat != null ? { lat: me.location.lat, lng: me.location.lng! } : null);
    const body = `SOS: ${message}.${where ? ` My location: https://www.openstreetmap.org/?mlat=${where.lat}&mlon=${where.lng}#map=17/${where.lat}/${where.lng}` : ''}`;
    const sep = Platform.OS === 'android' ? ';' : ',';
    Linking.openURL(`sms:${phones.join(sep)}${Platform.OS === 'ios' ? '&' : '?'}body=${encodeURIComponent(body)}`).catch(() =>
      Alert.alert('Could not open messages'),
    );
  };

  const fillScale = progress.interpolate({ inputRange: [0, 1], outputRange: [0.62, 1] });

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: mine ? colors.danger : '#fff' }}>
      <View style={styles.top}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Close">
          <Ionicons name="close" size={28} color={mine ? '#fff' : colors.text} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        {mine ? (
          <>
            <View style={styles.activeIcon}>
              <Ionicons name="radio" size={48} color={colors.danger} />
            </View>
            <Text style={[font.h1, { color: '#fff', textAlign: 'center' }]}>SOS sent</Text>
            <Text style={styles.activeText}>
              {others.length} family member{others.length === 1 ? '' : 's'} in {activeFamily?.name} {others.length === 1 ? 'was' : 'were'} alerted{' '}
              {timeAgo(mine.created_at)}
              {mine.lat != null ? ' with your location.' : '. Your location could not be determined.'}
            </Text>
            <View style={{ gap: 12, marginTop: space.xxl, alignSelf: 'stretch' }}>
              <Button title={`Call emergency ${EMERGENCY_NUMBER}`} icon="call" variant="dangerOutline" onPress={() => Linking.openURL(`tel:${EMERGENCY_NUMBER}`)} />
              {phones.length > 0 && <Button title="Also text family by SMS" icon="chatbubble-ellipses" variant="dangerOutline" onPress={smsFamily} />}
              <Button
                title="I'm safe now"
                icon="checkmark-circle"
                variant="secondary"
                onPress={() =>
                  resolveSos(mine.id)
                    .then(() => router.back())
                    .catch((e) => Alert.alert('Error', e.message))
                }
              />
            </View>
          </>
        ) : (
          <>
            <Text style={[font.h1, { textAlign: 'center' }]}>Emergency SOS</Text>
            <Text style={[font.body, { color: colors.textMuted, textAlign: 'center', marginTop: 6 }]}>
              Hold the button to alert everyone in {activeFamily?.name ?? 'your family'} with your live location.
            </Text>

            {!online && (
              <View style={{ marginTop: space.lg, alignSelf: 'stretch' }}>
                <Banner tone="warning" icon="cloud-offline" text="You're offline. Call emergency services or send an SMS instead." />
              </View>
            )}

            <View style={styles.chips}>
              {MESSAGES.map((m) => (
                <View key={m} style={{ marginBottom: 8 }}>
                  <Chip label={m} active={m === message} onPress={() => setMessage(m)} />
                </View>
              ))}
            </View>

            <Pressable onPressIn={pressIn} onPressOut={pressOut} disabled={sending || !online} style={styles.holdWrap} accessibilityLabel="Hold to send SOS">
              <View style={[styles.ring, !online && { opacity: 0.4 }]}>
                <Animated.View style={[styles.fill, { transform: [{ scale: fillScale }] }]} />
                <View style={styles.core}>
                  <Text style={styles.coreText}>{sending ? 'SENDING…' : 'SOS'}</Text>
                  <Text style={styles.coreSub}>{sending ? 'Getting location' : 'Hold 3 sec'}</Text>
                </View>
              </View>
            </Pressable>

            <View style={{ gap: 10, alignSelf: 'stretch' }}>
              <Button title={`Call emergency ${EMERGENCY_NUMBER}`} icon="call" variant="dangerOutline" onPress={() => Linking.openURL(`tel:${EMERGENCY_NUMBER}`)} />
              {phones.length > 0 && <Button title="Text family by SMS" icon="chatbubble-ellipses" variant="secondary" onPress={smsFamily} />}
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  top: { paddingHorizontal: space.lg, paddingTop: space.sm, alignItems: 'flex-start' },
  content: { padding: space.xl, alignItems: 'center', paddingBottom: 48 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', marginTop: space.xl },
  holdWrap: { marginVertical: space.xl },
  ring: { width: 220, height: 220, borderRadius: 110, backgroundColor: colors.dangerSoft, alignItems: 'center', justifyContent: 'center' },
  fill: { position: 'absolute', width: 220, height: 220, borderRadius: 110, backgroundColor: '#FB7185' },
  core: {
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 10,
    shadowColor: colors.danger,
    shadowOpacity: 0.5,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
  },
  coreText: { color: '#fff', fontSize: 32, fontWeight: '900', letterSpacing: 1 },
  coreSub: { color: 'rgba(255,255,255,0.85)', fontSize: 12.5, fontWeight: '600', marginTop: 2 },
  activeIcon: { width: 100, height: 100, borderRadius: 50, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', marginVertical: space.xl },
  activeText: { color: 'rgba(255,255,255,0.92)', fontSize: 16, textAlign: 'center', marginTop: space.md, lineHeight: 23 },
});
