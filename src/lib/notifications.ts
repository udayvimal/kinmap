import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';

const NOTIFIED_KEY = 'kinmap.notifiedIds';
const LAST_CHECK_KEY = 'kinmap.lastAlertCheck';

export const CHANNEL_SOS = 'sos-alerts';
export const CHANNEL_FAMILY = 'family-updates';

let configured = false;

export async function setupNotifications(): Promise<void> {
  if (configured) return;
  configured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_SOS, {
      name: 'SOS alerts',
      description: 'Emergency alerts from your family',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 600, 250, 600, 250, 600],
      lightColor: '#E11D48',
      enableVibrate: true,
      bypassDnd: true,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
    await Notifications.setNotificationChannelAsync(CHANNEL_FAMILY, {
      name: 'Family updates',
      description: 'Members joining, low battery and other updates',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }
}

export async function notificationsGranted(): Promise<boolean> {
  const { status } = await Notifications.getPermissionsAsync();
  return status === 'granted';
}

export async function requestNotificationPermission(): Promise<boolean> {
  await setupNotifications();
  const current = await Notifications.getPermissionsAsync();
  if (current.status === 'granted') return true;
  if (!current.canAskAgain) return false;
  const { status } = await Notifications.requestPermissionsAsync();
  return status === 'granted';
}

/** Shows a local notification once per `dedupeId` (shared by foreground and background paths). */
export async function notifyOnce(
  dedupeId: string,
  title: string,
  body: string,
  channel: string = CHANNEL_FAMILY,
  data: Record<string, unknown> = {},
): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(NOTIFIED_KEY);
    const ids: string[] = raw ? JSON.parse(raw) : [];
    if (ids.includes(dedupeId)) return;
    ids.push(dedupeId);
    await AsyncStorage.setItem(NOTIFIED_KEY, JSON.stringify(ids.slice(-100)));
    await setupNotifications();
    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        data,
        sound: true,
        priority:
          channel === CHANNEL_SOS
            ? Notifications.AndroidNotificationPriority.MAX
            : Notifications.AndroidNotificationPriority.DEFAULT,
      },
      trigger: Platform.OS === 'android' ? { channelId: channel } : null,
    });
  } catch (e) {
    console.warn('notifyOnce failed', e);
  }
}

/**
 * Polls for SOS alerts raised since the last check. Used from the background
 * location task so alerts arrive even when the app is not on screen, without
 * needing a paid / proprietary push service.
 */
export async function checkForNewAlerts(client: SupabaseClient, myId: string): Promise<void> {
  const last = (await AsyncStorage.getItem(LAST_CHECK_KEY)) ?? new Date(Date.now() - 10 * 60_000).toISOString();
  const now = new Date().toISOString();
  const { data, error } = await client
    .from('sos_alerts')
    .select('id, user_id, message, created_at, family_id')
    .gt('created_at', last)
    .is('resolved_at', null)
    .neq('user_id', myId)
    .order('created_at', { ascending: true })
    .limit(10);
  if (error || !data) return;
  await AsyncStorage.setItem(LAST_CHECK_KEY, now);
  if (data.length === 0) return;
  const ids = [...new Set(data.map((a) => a.user_id))];
  const { data: profiles } = await client.from('profiles').select('id, display_name').in('id', ids);
  const nameOf = (id: string) => profiles?.find((p) => p.id === id)?.display_name ?? 'A family member';
  for (const a of data) {
    await notifyOnce(
      `sos:${a.id}`,
      `🚨 SOS from ${nameOf(a.user_id)}`,
      a.message ? `"${a.message}" – tap to see their location` : 'They need help. Tap to see their location.',
      CHANNEL_SOS,
      { type: 'sos', userId: a.user_id, alertId: a.id },
    );
  }
}
