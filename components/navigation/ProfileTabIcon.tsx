import { Ionicons } from '@expo/vector-icons'
import React, { useEffect, useState } from 'react'
import { Image, StyleSheet, View } from 'react-native'

import { AfterhoursTheme } from '@/constants/Colors'
import { useAuth } from '@/lib/auth-context'
import { supabase } from '@/lib/supabase'

const SIZE = 26

/**
 * Footer icon for the Profile tab: the signed-in account's photo (users and businesses),
 * with a lime ring when the tab is active. Falls back to the default person icon when signed
 * out, without a photo, or while the photo loads.
 */
export function ProfileTabIcon({ color, focused }: { color: string; focused: boolean }) {
  const { session, profile } = useAuth()
  const path = session ? profile?.avatar_path ?? null : null
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let active = true
    setUrl(null)
    setFailed(false)
    if (!path) return
    supabase.storage
      .from('avatars')
      .createSignedUrl(path, 60 * 60 * 24)
      .then(({ data, error }) => {
        if (!active) return
        if (error) {
          console.error('[ProfileTabIcon] Could not load profile photo:', error.message)
          return
        }
        setUrl(data.signedUrl)
      })
      .catch(() => undefined)
    return () => {
      active = false
    }
  }, [path])

  if (!url || failed) {
    return <Ionicons name={focused ? 'person' : 'person-outline'} size={21} color={color} />
  }

  return (
    <View style={[styles.ring, focused ? styles.ringActive : styles.ringIdle]}>
      <Image source={{ uri: url }} style={styles.image} onError={() => setFailed(true)} />
    </View>
  )
}

const styles = StyleSheet.create({
  ring: {
    width: SIZE + 4,
    height: SIZE + 4,
    borderRadius: (SIZE + 4) / 2,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringActive: { borderColor: AfterhoursTheme.lime },
  ringIdle: { borderColor: 'rgba(255,255,255,0.18)' },
  image: {
    width: SIZE - 2,
    height: SIZE - 2,
    borderRadius: (SIZE - 2) / 2,
    backgroundColor: AfterhoursTheme.surfaceElevated,
  },
})
