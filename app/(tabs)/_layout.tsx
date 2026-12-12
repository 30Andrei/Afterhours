import { Feather, Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import React from 'react';
import { Platform, StyleSheet, View, Text, SafeAreaView, ScrollView } from 'react-native';

import { ProfileTabIcon } from '@/components/navigation/ProfileTabIcon';
import { TabSwipeArea } from '@/components/navigation/TabSwipeArea';
import { AfterhoursTheme } from '@/constants/Colors';
import { useAuth } from '@/lib/auth-context';
import { haptics } from '@/lib/haptics';
import { TutorialTarget, useTutorialScroll } from '@/lib/tutorial-targets';

/** The Home tab's outer ScrollView, registered so the app tour can scroll it. */
function HomeScrollShell({ children }: { children: React.ReactNode }) {
  const ref = useTutorialScroll('home-scroll');
  return <ScrollView ref={ref}>{children}</ScrollView>;
}

// Swipe order skips Create: it opens only from the + button, and swiping is off on it
const USER_TAB_ORDER = ['index', 'explore', 'my-events', 'profile'] as const;
const BUSINESS_TAB_ORDER = ['index', 'explore', 'business', 'profile'] as const;

/**
 * 5-tab bottom footer for normal users:
 *   Home | Explore | [+] | My Events | Profile
 * And focused 4-tab layout for Business accounts:
 *   Home | Explore | Dashboard | Profile
 */
export default function TabLayout() {
  const { isBusiness, session } = useAuth();
  const tabOrder = isBusiness ? BUSINESS_TAB_ORDER : USER_TAB_ORDER;

  return (
    <Tabs
      key={isBusiness ? 'tabs-business' : 'tabs-user'}
      screenListeners={({ navigation }) => ({
        tabPress: () => {
          // Tick only when actually switching, not when re-tapping the current tab
          if (!navigation.isFocused()) haptics.selection();
        },
        tabLongPress: () => haptics.light(),
      })}
      screenLayout={({ children, route, navigation }) => (
        route.name !== "index" ? <TabSwipeArea
          order={tabOrder}
          routeName={route.name}
          onNavigate={(target) => navigation.navigate(target)}>
          {children}
        </TabSwipeArea> : <HomeScrollShell>{children}</HomeScrollShell>
      )}
      screenOptions={{
        headerShown: false,
        animation: 'shift',
        tabBarActiveTintColor: AfterhoursTheme.lime,
        tabBarInactiveTintColor: AfterhoursTheme.textSecondary,
        tabBarStyle: styles.tabBar,
        tabBarLabelStyle: styles.tabLabel,
        tabBarItemStyle: styles.tabItem,
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'home' : 'home-outline'}
              size={21}
              color={typeof color === 'string' ? color : AfterhoursTheme.lime}
            />
          ),
        }}
      />

      <Tabs.Screen
        name="explore"
        options={{
          title: 'Explore',
          tabBarIcon: ({ color, focused }) => (
            <TutorialTarget id="tab-explore">
              <Ionicons
                name={focused ? 'compass' : 'compass-outline'}
                size={22}
                color={typeof color === 'string' ? color : AfterhoursTheme.textSecondary}
              />
            </TutorialTarget>
          ),
        }}
      />

      <Tabs.Screen
        name="create"
        options={{
          title: 'Create',
          href: isBusiness ? null : undefined,
          tabBarItemStyle: isBusiness ? styles.hiddenTab : styles.tabItem,
          tabBarLabel: () => null,
          tabBarIcon: () => (
            <TutorialTarget id="tab-create">
              <View style={styles.createButton}>
                <Feather name="plus" size={24} color={AfterhoursTheme.textDark} />
              </View>
            </TutorialTarget>
          ),
        }}
      />

      <Tabs.Screen
        name="business"
        options={{
          title: 'Dashboard',
          href: isBusiness ? undefined : null,
          tabBarItemStyle: isBusiness ? styles.tabItem : styles.hiddenTab,
          tabBarIcon: ({ color, focused }) => (
            <TutorialTarget id="tab-business">
              <Ionicons
                name={focused ? 'bar-chart' : 'bar-chart-outline'}
                size={21}
                color={typeof color === 'string' ? color : AfterhoursTheme.textSecondary}
              />
            </TutorialTarget>
          ),
        }}
      />

      <Tabs.Screen
        name="my-events"
        options={{
          title: 'My Events',
          href: isBusiness ? null : undefined,
          tabBarItemStyle: isBusiness ? styles.hiddenTab : styles.tabItem,
          tabBarIcon: ({ color }) => (
            <TutorialTarget id="tab-my-events">
              <MaterialCommunityIcons
                name="ticket-confirmation-outline"
                size={21}
                color={typeof color === 'string' ? color : AfterhoursTheme.textSecondary}
              />
            </TutorialTarget>
          ),
        }}
      />

      <Tabs.Screen
        name="profile"
        options={{
          // Not signed in: the tab leads to sign in / sign up.
          title: session ? 'Profile' : 'Guest',
          tabBarIcon: ({ color, focused }) => (
            <TutorialTarget id="tab-profile">
              <ProfileTabIcon
                focused={focused}
                color={typeof color === 'string' ? color : AfterhoursTheme.textSecondary}
              />
            </TutorialTarget>
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    backgroundColor: '#0B0B0B',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    height: Platform.OS === 'ios' ? 84 : 68,
    paddingTop: 6,
    paddingBottom: Platform.OS === 'ios' ? 24 : 10,
    paddingHorizontal: 4,
  },
  tabItem: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  hiddenTab: {
    display: 'none',
  },
  tabLabel: {
    fontSize: 10,
    fontWeight: '600',
    marginTop: 2,
  },
  createButton: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: AfterhoursTheme.lime,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 4,
    shadowColor: AfterhoursTheme.lime,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 6,
  },
});
