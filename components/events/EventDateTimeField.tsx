import { Feather } from '@expo/vector-icons'
import React from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { AfterhoursTheme } from '@/constants/Colors'

function formatLocalInput(value: Date) {
  const pad = (part: number) => String(part).padStart(2, '0')
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}T${pad(
    value.getHours()
  )}:${pad(value.getMinutes())}`
}

export function EventDateTimeField({
  value,
  onChange,
}: {
  value: Date
  onChange: (value: Date) => void
}) {
  return (
    <View>
      <Text style={styles.label}>DATE & TIME</Text>
      <View style={styles.inputRow}>
        <Feather name="calendar" size={16} color={AfterhoursTheme.lime} />
        {React.createElement('input', {
          type: 'datetime-local',
          value: formatLocalInput(value),
          min: formatLocalInput(new Date()),
          onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
            const date = new Date(event.currentTarget.value)
            if (!Number.isNaN(date.getTime())) onChange(date)
          },
          style: {
            colorScheme: 'dark',
            flex: 1,
            minWidth: 0,
            height: 46,
            border: 0,
            outline: 'none',
            color: '#F5F5F5',
            background: 'transparent',
            fontSize: 14,
            fontFamily: 'inherit',
          },
        })}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  label: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    marginBottom: 7,
  },
  inputRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: 'rgba(20, 20, 20, 0.94)',
  },
})
