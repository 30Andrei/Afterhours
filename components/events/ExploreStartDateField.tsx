import { Feather } from '@expo/vector-icons'
import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import { AfterhoursTheme } from '@/constants/Colors'

function formatLocalDate(value: Date) {
  const pad = (part: number) => String(part).padStart(2, '0')
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`
}

function parseLocalDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const [year, month, day] = value.split('-').map(Number)
  const parsed = new Date(year, month - 1, day, 0, 0, 0, 0)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

export function ExploreStartDateField({
  value,
  onChange,
}: {
  value: Date | null
  onChange: (value: Date | null) => void
}) {
  return (
    <View style={styles.inputRow}>
      <Feather name="calendar" size={16} color={AfterhoursTheme.lime} />
      {React.createElement('input', {
        type: 'date',
        value: value ? formatLocalDate(value) : '',
        min: formatLocalDate(new Date()),
        onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
          const parsed = parseLocalDate(event.currentTarget.value)
          onChange(parsed)
        },
        style: {
          colorScheme: 'dark',
          flex: 1,
          minWidth: 0,
          height: 44,
          border: 0,
          outline: 'none',
          color: value ? '#F5F5F5' : '#6B7280',
          background: 'transparent',
          fontSize: 14,
          fontFamily: 'inherit',
        },
      })}
      {value ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Clear start date"
          hitSlop={8}
          onPress={() => onChange(null)}
          style={styles.clearButton}>
          <Feather name="x" size={15} color={AfterhoursTheme.textSecondary} />
        </Pressable>
      ) : (
        <Text style={styles.hint}>OPTIONAL</Text>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  inputRow: {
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
  clearButton: {
    padding: 4,
  },
  hint: {
    color: AfterhoursTheme.textMuted,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
})
