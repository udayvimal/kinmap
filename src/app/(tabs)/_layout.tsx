import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router/js-tabs';
import React from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ColorValue } from 'react-native';
import { colors } from '../../lib/theme';
import { useFamily } from '../../providers/FamilyProvider';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const tabIcon = (name: IconName, active: IconName) =>
  function TabIcon({ color, focused }: { color: ColorValue | null; focused: boolean }) {
    return <Ionicons name={focused ? active : name} size={23} color={(color ?? undefined) as string | undefined} />;
  };

export default function TabsLayout() {
  const { activeSos, me } = useFamily();
  const insets = useSafeAreaInsets();
  const othersSos = activeSos.filter((a) => a.user_id !== me?.userId).length;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textFaint,
        tabBarLabelStyle: { fontSize: 11.5, fontWeight: '600' },
        tabBarStyle: { borderTopColor: colors.border, backgroundColor: '#fff', height: 60 + insets.bottom, paddingTop: 6, paddingBottom: 8 + insets.bottom },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: 'Map', tabBarIcon: tabIcon('map-outline', 'map'), tabBarBadge: othersSos ? 'SOS' : undefined }}
      />
      <Tabs.Screen name="family" options={{ title: 'Family', tabBarIcon: tabIcon('people-outline', 'people') }} />
      <Tabs.Screen name="history" options={{ title: 'History', tabBarIcon: tabIcon('time-outline', 'time') }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: tabIcon('settings-outline', 'settings') }} />
    </Tabs>
  );
}
