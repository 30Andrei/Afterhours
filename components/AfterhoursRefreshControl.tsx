import { RefreshControl, type RefreshControlProps } from 'react-native'

import { AfterhoursTheme } from '@/constants/Colors'
import { haptics } from '@/lib/haptics'

export function AfterhoursRefreshControl(props: RefreshControlProps) {
  return (
    <RefreshControl
      {...props}
      onRefresh={
        props.onRefresh
          ? () => {
              haptics.medium()
              props.onRefresh?.()
            }
          : undefined
      }
      tintColor={AfterhoursTheme.lime}
      title="Refreshing your night..."
      titleColor={AfterhoursTheme.textSecondary}
      colors={[AfterhoursTheme.lime]}
      progressBackgroundColor={AfterhoursTheme.surface}
    />
  )
}
