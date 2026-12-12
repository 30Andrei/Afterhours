import React, {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  type FlatList,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from 'react-native';

import { AfterhoursTheme } from '@/constants/Colors';
import type { EventSummary } from '@/lib/events'
import { HeroCarouselSkeleton } from './HeroCarouselSkeleton';
import { HeroEventCard } from './HeroEventCard';
import {
  DOTS_MARGIN_TOP,
  LIST_VERTICAL_PADDING,
  PERSPECTIVE,
  SIDE_ROTATION,
  useHeroCarouselLayout,
} from './heroCarouselLayout';

interface HeroCarouselProps {
  onJoinPress: (eventId: EventSummary['id']) => void;
  events: EventSummary[];
  loading: boolean;
  error: string | null;
  reload: (showLoading?: boolean) => Promise<void>;
  /** Event IDs the user has marked "I'm going" on. */
  goingIds?: ReadonlySet<string>;
  isBusiness?: boolean;
}

interface CarouselContentProps extends Pick<
  HeroCarouselProps,
  'onJoinPress' | 'goingIds' | 'isBusiness'
> {
  events: EventSummary[];
}

interface CarouselSlot {
  slotKey: string;
  event: EventSummary;
}

// Repeating the 5 events 5 times keeps wrap-around seamless without jumping every cycle
const LOOP_CYCLES = 5;
const MIDDLE_CYCLE = 2;

// Lets the cell renderer know which card is centered, so it can sit on top of its neighbours.
// Defined at module level so FlatList doesn't remount cells when the active index changes.
const ActiveIndexContext = createContext(0);

interface CarouselCellProps extends ViewProps {
  index: number;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}

function CarouselCell({ index, style, ...props }: CarouselCellProps) {
  const activeIndex = useContext(ActiveIndexContext);
  return <View {...props} style={[style, { zIndex: 100 - Math.abs(index - activeIndex) }]} />;
}

/**
 * Coverflow-style horizontal carousel. Side cards tilt toward the center card and overlap
 * behind it. Starts centered in a multi-cycle buffer so wrapping from 5 -> 1 happens
 * seamlessly with zero visual flicker, while pagination dots morph continuously with scroll.
 *
 * Only rendered once events have loaded, because its animated values are sized from `events`.
 */
function CarouselContent({ events, onJoinPress, goingIds, isBusiness }: CarouselContentProps) {
  const { cardWidth, snapInterval, sideInset } = useHeroCarouselLayout();

  const count = events.length;
  const initialSlot = MIDDLE_CYCLE * count;
  const initialOffset = initialSlot * snapInterval;

  const [activeIndex, setActiveIndex] = useState(initialSlot);

  const loopSlots: CarouselSlot[] = useMemo(() => {
    if (count === 0) return [];
    const slots: CarouselSlot[] = [];
    for (let cycle = 0; cycle < LOOP_CYCLES; cycle += 1) {
      for (let i = 0; i < count; i += 1) {
        const event = events[i];
        slots.push({ slotKey: `c${cycle}-${event.id}`, event });
      }
    }
    return slots;
  }, [count, events]);

  const listRef = useRef<FlatList<CarouselSlot>>(null);
  const scrollX = useRef(new Animated.Value(initialOffset)).current;

  // Per-dot animated values (width + lime fill opacity) driven continuously by scroll position
  const dotAnimations = useRef(
    events.map((_, index) => ({
      width: new Animated.Value(index === 0 ? 20 : 6),
      limeOpacity: new Animated.Value(index === 0 ? 1 : 0),
    })),
  ).current;

  const updateDotsFromOffset = useCallback(
    (offsetX: number) => {
      if (count === 0 || snapInterval <= 0) return;
      const rawPos = offsetX / snapInterval;
      const wrappedPos = ((rawPos % count) + count) % count;

      for (let i = 0; i < count; i += 1) {
        const diff = Math.abs(wrappedPos - i);
        const circularDist = Math.min(diff, count - diff);
        const focus = Math.max(0, 1 - circularDist);
        dotAnimations[i]?.width.setValue(6 + 14 * focus);
        dotAnimations[i]?.limeOpacity.setValue(focus);
      }
    },
    [count, dotAnimations, snapInterval],
  );

  // Sync initial centered position if viewport width changes
  useEffect(() => {
    scrollX.setValue(initialOffset);
    updateDotsFromOffset(initialOffset);
    setActiveIndex(initialSlot);
    requestAnimationFrame(() => {
      listRef.current?.scrollToOffset({ offset: initialOffset, animated: false });
    });
  }, [initialOffset, initialSlot, scrollX, updateDotsFromOffset]);

  const handleScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
        useNativeDriver: true,
        listener: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
          const x = e.nativeEvent.contentOffset.x;
          updateDotsFromOffset(x);
          if (snapInterval > 0) {
            setActiveIndex(Math.round(x / snapInterval)); // no re-render if unchanged
          }
        },
      }),
    [scrollX, updateDotsFromOffset, snapInterval],
  );

  // Only recenter silently if the user swipes far into the outer edge cycles
  const handleMomentumEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (count === 0) return;
      const rawSlot = Math.round(e.nativeEvent.contentOffset.x / snapInterval);
      if (rawSlot < count || rawSlot >= (LOOP_CYCLES - 1) * count) {
        const normalizedIndex = ((rawSlot % count) + count) % count;
        const targetOffset = (MIDDLE_CYCLE * count + normalizedIndex) * snapInterval;
        listRef.current?.scrollToOffset({ offset: targetOffset, animated: false });
        scrollX.setValue(targetOffset);
        updateDotsFromOffset(targetOffset);
        setActiveIndex(MIDDLE_CYCLE * count + normalizedIndex);
      }
    },
    [count, scrollX, snapInterval, updateDotsFromOffset],
  );

  return (
    <View style={styles.section}>
      {/* <Text style={styles.sectionLabel}>TOP 5 BY POINTS</Text> */}

      <ActiveIndexContext.Provider value={activeIndex}>
        <Animated.FlatList
          ref={listRef}
          data={loopSlots}
          // Re-render cards when the user's RSVPs change
          extraData={goingIds}
          keyExtractor={(item) => item.slotKey}
          horizontal
          showsHorizontalScrollIndicator={false}
          snapToInterval={snapInterval}
          snapToAlignment="start"
          decelerationRate="fast"
          disableIntervalMomentum
          initialNumToRender={7}
          maxToRenderPerBatch={7}
          windowSize={7}
          initialScrollIndex={initialSlot}
          contentOffset={{ x: initialOffset, y: 0 }}
          getItemLayout={(_, index) => ({
            length: snapInterval,
            offset: snapInterval * index,
            index,
          })}
          CellRendererComponent={CarouselCell}
          // Vertical padding keeps the tilted cards from being clipped
          contentContainerStyle={{ paddingHorizontal: sideInset, paddingVertical: LIST_VERTICAL_PADDING }}
          scrollEventThrottle={16}
          onScroll={handleScroll}
          onMomentumScrollEnd={handleMomentumEnd}
          renderItem={({ item, index }) => {
            const inputRange = [
              (index - 1) * snapInterval,
              index * snapInterval,
              (index + 1) * snapInterval,
            ];

            const scale = scrollX.interpolate({
              inputRange,
              outputRange: [0.9, 1, 0.9],
              extrapolate: 'clamp',
            });

            // Overlap mostly comes from snapInterval, so this nudge is small
            const translateX = scrollX.interpolate({
              inputRange,
              outputRange: [-cardWidth * 0.03, 0, cardWidth * 0.03],
              extrapolate: 'clamp',
            });

            // Side cards face the center. If they tilt away instead, swap the signs.
            const rotateY = scrollX.interpolate({
              inputRange,
              outputRange: [`-${SIDE_ROTATION}deg`, '0deg', `${SIDE_ROTATION}deg`],
              extrapolate: 'clamp',
            });

            const blurOpacity = scrollX.interpolate({
              inputRange,
              outputRange: [1, 0, 1],
              extrapolate: 'clamp',
            });

            const dimOpacity = scrollX.interpolate({
              inputRange,
              outputRange: [0.62, 0, 0.62],
              extrapolate: 'clamp',
            });

            return (
              <Animated.View
                style={{
                  width: snapInterval,
                  alignItems: 'center',
                  transform: [
                    { perspective: PERSPECTIVE }, // must come first
                    { translateX },
                    { rotateY },
                  ],
                }}
              >
                <HeroEventCard
                  event={item.event}
                  width={cardWidth}
                  scale={scale}
                  blurOpacity={blurOpacity}
                  dimOpacity={dimOpacity}
                  onJoinPress={onJoinPress}
                  going={goingIds?.has(item.event.id) ?? false}
                  isBusiness={isBusiness}
                />
              </Animated.View>
            );
          }}
        />
      </ActiveIndexContext.Provider>

      {/* Smoothly morphing 5-dot progress indicator */}
      <View style={styles.dotsRow}>
        {events.map((item, index) => {
          const anim = dotAnimations[index];
          return (
            <Animated.View key={item.id} style={[styles.dotBase, { width: anim.width }]}>
              <Animated.View style={[styles.dotLimeFill, { opacity: anim.limeOpacity }]} />
            </Animated.View>
          );
        })}
      </View>
    </View>
  );
}

/** Renders the five most popular upcoming events. */
export function HeroCarousel({
  onJoinPress,
  events,
  loading,
  error,
  reload,
  goingIds,
  isBusiness,
}: HeroCarouselProps) {
  // Skeleton only on the first load; when refetching on focus keep showing the current cards
  if (loading && events.length === 0) {
    return <HeroCarouselSkeleton />;
  }

  if (error || events.length === 0) {
    return (
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>TOP 5 BY POINTS</Text>
        <View style={styles.stateBox}>
          <Text style={styles.stateText}>
            {error ? "Couldn't load events." : 'No upcoming events yet.'}
          </Text>
          {error ? (
            <Text style={[styles.stateText, { paddingHorizontal: 24, textAlign: 'center' }]}>
              {error}
            </Text>
          ) : null}
          {error ? (
            <Text style={[styles.stateText, styles.retry]} onPress={() => void reload()}>
              Tap to retry
            </Text>
          ) : null}
        </View>
      </View>
    );
  }

  // Remount if the number of events changes, since the dot animations are sized at mount
  return (
    <CarouselContent
      key={events.length}
      events={events}
      onJoinPress={onJoinPress}
      goingIds={goingIds}
      isBusiness={isBusiness}
    />
  );
}

const styles = StyleSheet.create({
  section: {
    marginTop: 4,
  },
  stateBox: {
    height: 200,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  stateText: {
    color: 'rgba(255, 255, 255, 0.6)',
    fontSize: 14,
  },
  retry: {
    color: AfterhoursTheme.lime,
    fontWeight: '700',
  },
  sectionLabel: {
    color: AfterhoursTheme.lime,
    opacity: 0.88,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.2,
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  dotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    marginTop: DOTS_MARGIN_TOP,
  },
  dotBase: {
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
    overflow: 'hidden',
  },
  dotLimeFill: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: AfterhoursTheme.lime,
  },
});