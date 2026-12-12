import React from 'react'
import { Image, type ImageStyle, type StyleProp } from 'react-native'

export function PointsIcon({
  size,
  style,
}: {
  size: number
  style?: StyleProp<ImageStyle>
}) {
  return (
    <Image
      source={require('@/assets/images/graffiti_can.png')}
      resizeMode="contain"
      style={[{ width: size, height: size }, style]}
    />
  )
}
