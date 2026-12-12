import { Feather } from '@expo/vector-icons'
import { router, useLocalSearchParams } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Platform,
  Pressable,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import { AfterhoursRefreshControl } from '@/components/AfterhoursRefreshControl'
import { GraffitiBackground } from '@/components/home/GraffitiBackground'
import { FollowButton } from '@/components/social/FollowControls'
import { SocialAvatar } from '@/components/social/SocialAvatar'
import { AfterhoursTheme } from '@/constants/Colors'
import { useAuth } from '@/lib/auth-context'
import {
  fetchFollowingIds,
  fetchFollowList,
  socialDisplayName,
  type FollowListKind,
  type SocialProfile,
} from '@/lib/follows'
import { haptics } from '@/lib/haptics'
import { supabase } from '@/lib/supabase'

type OwnerProfile = Pick<SocialProfile, 'username' | 'account_type' | 'organization_name'>

const TABS: readonly FollowListKind[] = ['followers', 'following']

export default function FollowListScreen() {
  const params = useLocalSearchParams<{ id?: string | string[]; tab?: string | string[] }>()
  const profileId = Array.isArray(params.id) ? params.id[0] : params.id
  const initialTab: FollowListKind =
    (Array.isArray(params.tab) ? params.tab[0] : params.tab) === 'following' ? 'following' : 'followers'
  const { session } = useAuth()
  const viewerId = session?.user.id ?? null

  const [tab, setTab] = useState<FollowListKind>(initialTab)
  const [owner, setOwner] = useState<OwnerProfile | null>(null)
  const [lists, setLists] = useState<Record<FollowListKind, SocialProfile[]>>({
    followers: [],
    following: [],
  })
  const [followingIds, setFollowingIds] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pageWidth, setPageWidth] = useState(0)
  const [tabsWidth, setTabsWidth] = useState(0)
  const requestId = useRef(0)
  const pagerRef = useRef<ScrollViewInstance | null>(null)
  const scrollX = useRef(new Animated.Value(0)).current
  const positioned = useRef(false)
  const tabRef = useRef(tab)
  tabRef.current = tab

  const isBusinessOwner = owner?.account_type === 'business'
  // Businesses don't follow anyone: only their followers list exists
  const visibleTabs = isBusinessOwner ? TABS.slice(0, 1) : TABS

  const load = useCallback(
    async (showLoading = true) => {
      const current = ++requestId.current
      if (!profileId) {
        setError('This profile could not be found.')
        setLoading(false)
        return
      }
      if (showLoading) setLoading(true)
      setError(null)
      try {
        const [ownerResult, followers, following, mine] = await Promise.all([
          supabase
            .from('profiles')
            .select('username, account_type, organization_name')
            .eq('id', profileId)
            .maybeSingle(),
          fetchFollowList(profileId, 'followers'),
          fetchFollowList(profileId, 'following'),
          viewerId ? fetchFollowingIds(viewerId) : Promise.resolve(new Set<string>()),
        ])
        if (current !== requestId.current) return
        if (ownerResult.error) throw ownerResult.error
        setOwner((ownerResult.data as OwnerProfile | null) ?? null)
        setLists({ followers, following })
        setFollowingIds(mine)
      } catch (caught) {
        if (current !== requestId.current) return
        setError(caught instanceof Error ? caught.message : 'Could not load this list.')
      } finally {
        if (current === requestId.current) setLoading(false)
      }
    },
    [profileId, viewerId]
  )

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (isBusinessOwner && tab === 'following') setTab('followers')
  }, [isBusinessOwner, tab])

  // Open on the requested tab once the pager has a width
  useEffect(() => {
    if (pageWidth === 0 || positioned.current || loading) return
    positioned.current = true
    const index = visibleTabs.indexOf(tabRef.current)
    const x = Math.max(0, index) * pageWidth
    scrollX.setValue(x)
    requestAnimationFrame(() => pagerRef.current?.scrollTo({ x, animated: false }))
  }, [loading, pageWidth, scrollX, visibleTabs])

  const handleRefresh = async () => {
    if (refreshing) return
    setRefreshing(true)
    await load(false)
    setRefreshing(false)
  }

  const handleBack = () => {
    if (router.canGoBack()) router.back()
    else router.replace('/(tabs)')
  }

  const goToTab = (next: FollowListKind) => {
    if (next === tab) return
    haptics.selection()
    setTab(next)
    pagerRef.current?.scrollTo({ x: visibleTabs.indexOf(next) * pageWidth, animated: true })
  }

  const handlePageSettled = (offsetX: number) => {
    if (pageWidth === 0) return
    const next = visibleTabs[Math.round(offsetX / pageWidth)]
    if (next && next !== tabRef.current) {
      haptics.selection()
      setTab(next)
    }
  }

  const updateFollowing = (profile: string, next: boolean) =>
    setFollowingIds((current) => {
      const updated = new Set(current)
      if (next) updated.add(profile)
      else updated.delete(profile)
      return updated
    })

  const tabWidth = tabsWidth > 0 ? (tabsWidth - 8) / 2 : 0
  const indicatorX =
    pageWidth > 0
      ? scrollX.interpolate({
          inputRange: [0, pageWidth],
          outputRange: [0, tabWidth],
          extrapolate: 'clamp',
        })
      : 0

  const renderPage = (kind: FollowListKind) => (
    <View key={kind} style={{ width: pageWidth }}>
      <FlatList
        data={lists[kind]}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        refreshControl={<AfterhoursRefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
        ListHeaderComponent={error ? <Text style={styles.error}>{error}</Text> : undefined}
        ListEmptyComponent={
          !error ? (
            <Text style={[styles.empty, styles.state]}>
              {kind === 'followers' ? 'No followers yet.' : 'Not following anyone yet.'}
            </Text>
          ) : undefined
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => router.push({ pathname: '/profile/[id]', params: { id: item.id } })}
            style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
            <SocialAvatar path={item.avatar_path} size={46} business={item.account_type === 'business'} />
            <View style={styles.rowText}>
              <Text style={styles.name} numberOfLines={1}>
                {socialDisplayName(item)}
              </Text>
              <Text style={styles.meta} numberOfLines={1}>
                {item.account_type === 'business' ? `Business · @${item.username}` : `@${item.username}`}
              </Text>
            </View>
            <FollowButton
              compact
              profileId={item.id}
              following={followingIds.has(item.id)}
              onChange={(next) => updateFollowing(item.id, next)}
              onError={setError}
            />
          </Pressable>
        )}
      />
    </View>
  )

  return (
    <GraffitiBackground>
      <StatusBar style="light" />
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.column}>
          <View style={styles.header}>
            <Pressable onPress={handleBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="Go back">
              <Feather name="arrow-left" size={24} color={AfterhoursTheme.textPrimary} />
            </Pressable>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {owner ? socialDisplayName(owner).toUpperCase() : ' '}
            </Text>
            <View style={styles.headerSpacer} />
          </View>

          {!isBusinessOwner ? (
            <View style={styles.tabs} onLayout={(event) => setTabsWidth(event.nativeEvent.layout.width)}>
              {tabWidth > 0 ? (
                <Animated.View
                  pointerEvents="none"
                  style={[styles.tabIndicator, { width: tabWidth, transform: [{ translateX: indicatorX }] }]}
                />
              ) : null}
              {TABS.map((key) => (
                <Pressable
                  key={key}
                  onPress={() => goToTab(key)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: tab === key }}
                  style={styles.tab}>
                  <Text style={[styles.tabText, tab === key && styles.tabTextActive]}>
                    {key.toUpperCase()} ({lists[key].length})
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <Text style={styles.sectionLabel}>FOLLOWERS</Text>
          )}

          <View style={styles.pager} onLayout={(event) => setPageWidth(event.nativeEvent.layout.width)}>
            {loading ? (
              <ActivityIndicator color={AfterhoursTheme.lime} style={styles.state} />
            ) : pageWidth > 0 ? (
              <Animated.ScrollView
                ref={pagerRef}
                horizontal
                pagingEnabled
                bounces={false}
                showsHorizontalScrollIndicator={false}
                scrollEventThrottle={16}
                onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
                  useNativeDriver: true,
                })}
                onMomentumScrollEnd={(event) => handlePageSettled(event.nativeEvent.contentOffset.x)}
                onScrollEndDrag={(event) => {
                  // Web has no momentum events; settle on drag end there
                  if (Platform.OS === 'web') handlePageSettled(event.nativeEvent.contentOffset.x)
                }}>
                {visibleTabs.map(renderPage)}
              </Animated.ScrollView>
            ) : null}
          </View>
        </View>
      </SafeAreaView>
    </GraffitiBackground>
  )
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  column: { flex: 1, width: '100%', maxWidth: 460, alignSelf: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 16,
  },
  headerTitle: {
    flex: 1,
    color: AfterhoursTheme.textPrimary,
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 1.2,
    textAlign: 'center',
  },
  headerSpacer: { width: 24 },
  tabs: {
    flexDirection: 'row',
    marginHorizontal: 20,
    marginBottom: 12,
    padding: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surface,
  },
  tab: { flex: 1, minHeight: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 999 },
  tabIndicator: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 4,
    borderRadius: 999,
    backgroundColor: AfterhoursTheme.lime,
  },
  pager: { flex: 1 },
  tabText: { color: AfterhoursTheme.textSecondary, fontSize: 11, fontWeight: '900', letterSpacing: 0.8 },
  tabTextActive: { color: AfterhoursTheme.textDark },
  sectionLabel: {
    color: AfterhoursTheme.lime,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.9,
    marginHorizontal: 20,
    marginBottom: 10,
  },
  listContent: { flexGrow: 1, paddingHorizontal: 20, paddingBottom: 30, gap: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surface,
  },
  rowPressed: { opacity: 0.82 },
  rowText: { flex: 1, gap: 2 },
  name: { color: AfterhoursTheme.textPrimary, fontSize: 14, fontWeight: '800' },
  meta: { color: AfterhoursTheme.textSecondary, fontSize: 12 },
  state: { paddingVertical: 40 },
  empty: { color: AfterhoursTheme.textSecondary, fontSize: 13, textAlign: 'center' },
  error: { color: '#FF8888', fontSize: 12, lineHeight: 17, marginBottom: 10 },
})
