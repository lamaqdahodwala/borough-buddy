import { Tabs } from 'expo-router/js-tabs';

import { colors, typography } from '@/theme/tokens';

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.background },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textSubtle,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        // No icon set is bundled yet, so tabs are text-only. "beside-icon" centers the label.
        tabBarIconStyle: { display: 'none' },
        tabBarLabelPosition: 'beside-icon',
        tabBarLabelStyle: {
          fontSize: typography.label.fontSize,
          fontWeight: '600',
          marginStart: 0,
          marginEnd: 0,
        },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarButtonTestID: 'tab-home' }} />
      <Tabs.Screen name="groups" options={{ title: 'Groups', tabBarButtonTestID: 'tab-groups' }} />
      <Tabs.Screen
        name="messages"
        options={{ title: 'Messages', tabBarButtonTestID: 'tab-messages' }}
      />
      <Tabs.Screen
        name="profile"
        options={{ title: 'Profile', tabBarButtonTestID: 'tab-profile' }}
      />
    </Tabs>
  );
}
