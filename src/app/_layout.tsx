import * as Notifications from 'expo-notifications';
import { Stack, useRouter, useSegments } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFlag } from '../lib/flags';
import { setupNotifications } from '../lib/notifications';
import { colors } from '../lib/theme';
import { AuthProvider, useAuth } from '../providers/AuthProvider';
import { FamilyProvider, useFamily } from '../providers/FamilyProvider';
import { SharingProvider } from '../providers/SharingProvider';

SplashScreen.preventAutoHideAsync().catch(() => {});

/** Decides which part of the app the user may see and redirects accordingly. */
function Gate() {
  const { ready, client, session, onboarded } = useAuth();
  const { loaded, families } = useFamily();
  const permissionsSeen = useFlag('permissionsSeen');
  const segments = useSegments() as string[];
  const router = useRouter();

  useEffect(() => {
    if (!ready || permissionsSeen === null) return;
    if (session && !loaded) return; // wait for families before choosing a screen
    SplashScreen.hideAsync().catch(() => {});

    const here = segments[0] ?? '(tabs)';
    let allowed: string[];
    let target: string;
    if (!onboarded) {
      allowed = ['onboarding'];
      target = '/onboarding';
    } else if (!client) {
      allowed = ['server-setup'];
      target = '/server-setup';
    } else if (!session) {
      allowed = ['(auth)', 'server-setup'];
      target = '/sign-in';
    } else if (families.length === 0) {
      allowed = ['family-setup', 'server-setup', 'profile'];
      target = '/family-setup';
    } else if (!permissionsSeen) {
      allowed = ['permissions'];
      target = '/permissions';
    } else {
      allowed = ['(tabs)', 'member', 'sos', 'profile', 'family-setup', 'permissions', 'server-setup'];
      target = '/';
    }
    if (!allowed.includes(here)) router.replace(target as any);
  }, [ready, client, session, onboarded, loaded, families.length, permissionsSeen, segments, router]);

  // Tapping an SOS notification opens that member (also when it cold-started the app).
  const signedInWithFamily = ready && !!session && loaded && families.length > 0 && !!permissionsSeen;
  useEffect(() => {
    if (!signedInWithFamily) return;
    const open = (resp: Notifications.NotificationResponse | null) => {
      const data = resp?.notification.request.content.data as { type?: string; userId?: string } | undefined;
      if (data?.type === 'sos' && data.userId) {
        router.push({ pathname: '/member/[id]', params: { id: data.userId } });
        Notifications.clearLastNotificationResponse();
      }
    };
    open(Notifications.getLastNotificationResponse());
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, [router, signedInWithFamily]);

  return null;
}

export default function RootLayout() {
  useEffect(() => {
    setupNotifications().catch(() => {});
  }, []);

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <FamilyProvider>
          <SharingProvider>
            <StatusBar style="dark" />
            <Gate />
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: colors.bg },
                animation: 'slide_from_right',
              }}
            >
              <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
              <Stack.Screen name="(tabs)" options={{ animation: 'fade' }} />
              <Stack.Screen name="sos" options={{ presentation: 'modal', animation: 'slide_from_bottom' }} />
              <Stack.Screen
                name="member/[id]"
                options={{ headerShown: true, title: '', headerShadowVisible: false, headerStyle: { backgroundColor: colors.bg } }}
              />
              <Stack.Screen
                name="profile"
                options={{ headerShown: true, title: 'Edit profile', headerShadowVisible: false, headerStyle: { backgroundColor: colors.bg } }}
              />
            </Stack>
          </SharingProvider>
        </FamilyProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
