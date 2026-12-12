import { Feather } from '@expo/vector-icons'
import React, { useEffect, useState } from 'react'
import { Image, StyleSheet, View } from 'react-native'

import { AfterhoursTheme } from '@/constants/Colors'
import { supabase } from '@/lib/supabase'

/** Round profile photo from the private avatars bucket, with an icon fallback. */
export function SocialAvatar({
  path,
  size = 42,
  business = false,
}: {
  path: string | null
  size?: number
  business?: boolean
}) {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setUrl(null)
    if (!path) return
    void supabase.storage
      .from('avatars')
      .createSignedUrl(path, 60 * 60)
      .then(({ data, error }) => {
        if (!active) return
        if (error) {
          console.error('[SocialAvatar] Could not load profile photo:', error.message)
          return
        }
        setUrl(data.signedUrl)
      })
      .catch((caught: Error) => {
        if (active) console.error('[SocialAvatar] Could not load profile photo:', caught.message)
      })
    return () => {
      active = false
    }
  }, [path])

  const shape = { width: size, height: size, borderRadius: size / 2 }

  if (url) return <Image source={{ uri: url }} style={[styles.image, shape]} />

  return (
    <View style={[styles.placeholder, shape]}>
      <Feather
        name={business ? 'briefcase' : 'user'}
        size={Math.round(size * 0.45)}
        color={AfterhoursTheme.lime}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  image: { backgroundColor: AfterhoursTheme.surfaceElevated },
  placeholder: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.35)',
    backgroundColor: AfterhoursTheme.surface,
  },
})
