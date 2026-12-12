import { Feather } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AfterhoursTheme } from '@/constants/Colors';
import { haptics } from '@/lib/haptics';

export type MyEventsTabKey = 'voted' | 'created';

interface SegmentedTabsProps {
  activeTab: MyEventsTabKey;
  votedCount: number;
  createdCount: number;
  onChangeTab: (tab: MyEventsTabKey) => void;
}

/**
 * Pill toggle switching between positively voted events and user-created events.
 */
export function SegmentedTabs({
  activeTab,
  votedCount,
  createdCount,
  onChangeTab,
}: SegmentedTabsProps) {
  const isVotedActive = activeTab === 'voted';
  const isCreatedActive = activeTab === 'created';

  return (
    <View style={styles.track}>
      <Pressable
        onPress={() => {
          if (!isVotedActive) haptics.selection();
          onChangeTab('voted');
        }}
        style={[styles.tabButton, isVotedActive && styles.tabButtonActive]}
        accessibilityRole="tab"
        accessibilityState={{ selected: isVotedActive }}>
        <Feather
          name="thumbs-up"
          size={14}
          color={isVotedActive ? AfterhoursTheme.textDark : AfterhoursTheme.textSecondary}
        />
        <Text
          style={[styles.tabText, isVotedActive && styles.tabTextActive]}
          numberOfLines={1}>
          BACKED IT ({votedCount})
        </Text>
      </Pressable>

      <Pressable
        onPress={() => {
          if (!isCreatedActive) haptics.selection();
          onChangeTab('created');
        }}
        style={[styles.tabButton, isCreatedActive && styles.tabButtonActive]}
        accessibilityRole="tab"
        accessibilityState={{ selected: isCreatedActive }}>
        <Feather
          name="user"
          size={14}
          color={isCreatedActive ? AfterhoursTheme.textDark : AfterhoursTheme.textSecondary}
        />
        <Text
          style={[styles.tabText, isCreatedActive && styles.tabTextActive]}
          numberOfLines={1}>
          MY OWN ({createdCount})
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    backgroundColor: AfterhoursTheme.surface,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    padding: 4,
    gap: 4,
  },
  tabButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 999,
  },
  tabButtonActive: {
    backgroundColor: AfterhoursTheme.lime,
  },
  tabText: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  tabTextActive: {
    color: AfterhoursTheme.textDark,
  },
});
