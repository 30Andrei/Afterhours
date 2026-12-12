import { RefreshControl, type RefreshControlProps } from 'react-native'

import { AfterhoursTheme } from '@/constants/Colors'

export function AfterhoursRefreshControl(props: RefreshControlProps) {
  return (
    <RefreshControl
      {...props}
      tintColor={AfterhoursTheme.lime}
      title="Refreshing your night..."
      titleColor={AfterhoursTheme.textSecondary}
      colors={[AfterhoursTheme.lime]}
      progressBackgroundColor={AfterhoursTheme.surface}
    />
  )
}
