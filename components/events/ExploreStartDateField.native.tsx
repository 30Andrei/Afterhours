import { Feather } from '@expo/vector-icons'
import DateTimePicker, {
  DateTimePickerAndroid,
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker'
import React, { useState } from 'react'
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native'

import { AfterhoursTheme } from '@/constants/Colors'

function formatDisplayDate(value: Date) {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(value)
}

export function ExploreStartDateField({
  value,
  onChange,
}: {
  value: Date | null
  onChange: (value: Date | null) => void
}) {
  const [iosPickerOpen, setIosPickerOpen] = useState(false)

  const handleOpenPicker = () => {
    const initial = value ?? new Date()
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: initial,
        mode: 'date',
        display: 'calendar',
        minimumDate: new Date(),
        onValueChange: (_event, selectedDate) => {
          if (selectedDate) {
            const normalized = new Date(selectedDate)
            normalized.setHours(0, 0, 0, 0)
            onChange(normalized)
          }
        },
      })
      return
    }

    if (!value) {
      const today = new Date()
      today.setHours(0, 0, 0, 0)
      onChange(today)
    }
    setIosPickerOpen((open) => !open)
  }

  const handleIosChange = (_event: DateTimePickerEvent, selectedDate?: Date) => {
    if (selectedDate) {
      const normalized = new Date(selectedDate)
      normalized.setHours(0, 0, 0, 0)
      onChange(normalized)
    }
  }

  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Select start date"
        onPress={handleOpenPicker}
        style={[styles.button, value && styles.buttonActive]}>
        <Feather name="calendar" size={16} color={AfterhoursTheme.lime} />
        <Text style={[styles.value, !value && styles.placeholder]} numberOfLines={1}>
          {value ? formatDisplayDate(value) : 'Choose custom start date'}
        </Text>
        {value ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Clear start date"
            hitSlop={8}
            onPress={(event) => {
              event.stopPropagation()
              setIosPickerOpen(false)
              onChange(null)
            }}
            style={styles.clearButton}>
            <Feather name="x" size={15} color={AfterhoursTheme.textSecondary} />
          </Pressable>
        ) : (
          <Feather
            name={iosPickerOpen ? 'chevron-up' : 'chevron-down'}
            size={16}
            color={AfterhoursTheme.textMuted}
          />
        )}
      </Pressable>

      {Platform.OS === 'ios' && iosPickerOpen ? (
        <View style={styles.iosPickerCard}>
          <DateTimePicker
            value={value ?? new Date()}
            mode="date"
            display="spinner"
            minimumDate={new Date()}
            onChange={handleIosChange}
            themeVariant="dark"
            locale="en-GB"
          />
          <Pressable onPress={() => setIosPickerOpen(false)} style={styles.iosDoneButton}>
            <Text style={styles.iosDoneText}>DONE</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  )
}

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: 'rgba(20, 20, 20, 0.94)',
  },
  buttonActive: {
    borderColor: 'rgba(212, 255, 0, 0.45)',
  },
  value: {
    flex: 1,
    color: AfterhoursTheme.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  placeholder: {
    color: AfterhoursTheme.textMuted,
    fontWeight: '400',
  },
  clearButton: {
    padding: 4,
  },
  iosPickerCard: {
    marginTop: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surfaceElevated,
    overflow: 'hidden',
  },
  iosDoneButton: {
    alignItems: 'center',
    paddingVertical: 11,
    borderTopWidth: 1,
    borderTopColor: AfterhoursTheme.border,
  },
  iosDoneText: {
    color: AfterhoursTheme.lime,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
})
