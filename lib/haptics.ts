import * as Haptics from 'expo-haptics'
import { Platform } from 'react-native'

/**
 * App-wide haptic feedback. Every call is fire-and-forget and never throws: devices
 * without a haptic engine (and most browsers) simply do nothing.
 * On web, falls back to navigator.vibrate where the browser supports it (Android Chrome).
 */

function vibrateWeb(pattern: number | number[]) {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(pattern)
    } catch {
      // Ignored: vibration is a nice-to-have
    }
  }
}

function run(native: () => Promise<void>, webPattern: number | number[]) {
  if (Platform.OS === 'web') {
    vibrateWeb(webPattern)
    return
  }
  native().catch(() => {
    // Ignored: haptics are a nice-to-have
  })
}

export const haptics = {
  /** Tiny tick for keypad presses, chips and toggles. */
  selection: () => run(() => Haptics.selectionAsync(), 8),
  /** Light tap for opening sheets and secondary buttons. */
  light: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light), 12),
  /** Firm tap for primary actions. */
  medium: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium), 20),
  /** Heavy thump, e.g. the moment points are committed. */
  heavy: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy), 35),
  /** Completed successfully. */
  success: () =>
    run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success), [20, 60, 40]),
  /** Destructive or cautionary action. */
  warning: () =>
    run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning), [30, 50, 30]),
  /** Invalid input or failed request. */
  error: () =>
    run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error), [40, 40, 40, 40, 40]),
}
