import { Feather } from '@expo/vector-icons'
import { router, useLocalSearchParams } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native'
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

export default function FollowListScreen() {
  const params = useLocalSearchParams<{ id?: string | string[]; tab?: string | string[] }>()
  const profileId = Array.isArray(params.id) ? params.id[0] : params.id
  const initialTab = (Array.isArray(params.tab) ? params.tab[0] : params.tab) === 'following' ? 'following' : 'followers'
  const { session } = useAuth()
  const viewerId = session?.user.id ?? null

  const [tab, setTab] = useState<FollowListKind>(initialTab)
  const [owner, setOwner] = useState<OwnerProfile | null>(null)
  const [people, setPeople] = useState<SocialProfile[]>([])
  const [followingIds, setFollowingIds] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const requestId = useRef(0)

  const isBusinessOwner = owner?.account_type === 'business'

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
        const [ownerResult, list, mine] = await Promise.all([
          supabase
            .from('profiles')
            .select('username, account_type, organization_name')
            .eq('id', profileId)
            .maybeSingle(),
          fetchFollowList(profileId, tab),
          viewerId ? fetchFollowingIds(viewerId) : Promise.resolve(new Set<string>()),
        ])
        if (current !== requestId.current) return
        if (ownerResult.error) throw ownerResult.error
        setOwner((ownerResult.data as OwnerProfile | null) ?? null)
        setPeople(list)
        setFollowingIds(mine)
      } catch (caught) {
        if (current !== requestId.current) return
        setError(caught instanceof Error ? caught.message : 'Could not load this list.')
      } finally {
        if (current === requestId.current) setLoading(false)
      }
    },
    [profileId, tab, viewerId]
  )

  useEffect(() => {
    void load()
  }, [load])

  // Businesses don't follow anyone: only their followers list exists
  useEffect(() => {
    if (isBusinessOwner && tab === 'following') setTab('followers')
  }, [isBusinessOwner, tab])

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

  const switchTab = (next: FollowListKind) => {
    if (next === tab) return
    haptics.selection()
    setPeople([])
    setTab(next)
  }

  const emptyMessage =
    tab === 'followers'
      ? 'No followers yet.'
      : 'Not following anyone yet.'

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
            <View style={styles.tabs}>
              {(['followers', 'following'] as const).map((key) => (
                <Pressable
                  key={key}
                  onPress={() => switchTab(key)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: tab === key }}
                  style={[styles.tab, tab === key && styles.tabActive]}>
                  <Text style={[styles.tabText, tab === key && styles.tabTextActive]}>
                    {key.toUpperCase()}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <Text style={styles.sectionLabel}>FOLLOWERS</Text>
          )}

          {loading && people.length === 0 ? (
            <ActivityIndicator color={AfterhoursTheme.lime} style={styles.state} />
          ) : (
            <FlatList
              data={people}
              keyExtractor={(item) => item.id}
              contentContainerStyle={styles.listContent}
              refreshControl={
                <AfterhoursRefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
              }
              ListHeaderComponent={error ? <Text style={styles.error}>{error}</Text> : undefined}
              ListEmptyComponent={
                !error ? <Text style={[styles.empty, styles.state]}>{emptyMessage}</Text> : undefined
              }
              renderItem={({ item }) => (
                <Pressable
                  onPress={() => router.push({ pathname: '/profile/[id]', params: { id: item.id } })}
                  style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}>
                  <SocialAvatar
                    path={item.avatar_path}
                    size={46}
                    business={item.account_type === 'business'}
                  />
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
                    onChange={(next) =>
                      setFollowingIds((current) => {
                        const updated = new Set(current)
                        if (next) updated.add(item.id)
                        else updated.delete(item.id)
                        return updated
                      })
                    }
                    onError={setError}
                  />
                </Pressable>
              )}
            />
          )}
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
  tabActive: { backgroundColor: AfterhoursTheme.lime },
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
