import { Feather } from '@expo/vector-icons';
import React, { useMemo, useRef } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';

import { AfterhoursTheme } from '@/constants/Colors';
import { haptics } from '@/lib/haptics';

export type MyEventsTabKey = 'voted' | 'created';

interface SegmentedTabsProps {
  activeTab: MyEventsTabKey;
  votedCount: number;
  createdCount: number;
  onChangeTab: (tab: MyEventsTabKey) => void;
}

/** Height of the strip just above the footer where a swipe changes footer tab instead. */
const FOOTER_SWIPE_STRIP = 70;

/**
 * Props for a View covering the whole page: a horizontal swipe anywhere on it switches
 * section. It claims the swipe before the page-level tab swipe, except for swipes that
 * start in a thin strip just above the footer, which still move between footer tabs.
 */
export function useSectionSwipe(
  activeTab: MyEventsTabKey,
  onChangeTab: (tab: MyEventsTabKey) => void,
) {
  const latest = useRef({ activeTab, onChangeTab });
  latest.current = { activeTab, onChangeTab };
  const viewRef = useRef<React.ComponentRef<typeof View> | null>(null);
  // Bottom edge of the area in window coordinates
  const bottomEdge = useRef<number | null>(null);

  const panHandlers = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, { dx, dy, y0 }) => {
          if (bottomEdge.current !== null && y0 > bottomEdge.current - FOOTER_SWIPE_STRIP) {
            return false;
          }
          return Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.5;
        },
        onPanResponderTerminationRequest: () => false,
        onPanResponderRelease: (_event, { dx, vx }) => {
          if (Math.abs(dx) < 30 && Math.abs(vx) < 0.4) return;
          const target: MyEventsTabKey = dx < 0 ? 'created' : 'voted';
          const { activeTab: current, onChangeTab: change } = latest.current;
          if (target === current) {
            haptics.light();
            return;
          }
          haptics.selection();
          change(target);
        },
      }).panHandlers,
    [],
  );

  const onLayout = () => {
    viewRef.current?.measureInWindow((_x, y, _width, height) => {
      bottomEdge.current = y + height;
    });
  };

  return { ref: viewRef, onLayout, ...panHandlers };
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
