import { Feather } from '@expo/vector-icons'
import React from 'react'
import { StyleSheet, Text, TextInput, View } from 'react-native'

import { AfterhoursTheme } from '@/constants/Colors'

type DateOfBirthFieldProps = {
  label: string
  value: string
  onChangeText: (value: string) => void
}

export function DateOfBirthField({ label, value, onChangeText }: DateOfBirthFieldProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.inputRow}>
        <Feather name="calendar" size={16} color={AfterhoursTheme.lime} />
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder="YYYY-MM-DD"
          placeholderTextColor={AfterhoursTheme.textMuted}
          style={styles.input}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={10}
        />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  field: { marginBottom: 14 },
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
    paddingHorizontal: 13,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: 'rgba(20, 20, 20, 0.94)',
  },
  input: { flex: 1, color: AfterhoursTheme.textPrimary, paddingVertical: 11, fontSize: 14 },
})
