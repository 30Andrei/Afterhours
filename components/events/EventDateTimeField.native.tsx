import { Feather } from '@expo/vector-icons'
import DateTimePicker, {
  DateTimePickerAndroid,
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker'
import React, { useState } from 'react'
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native'

import { AfterhoursTheme } from '@/constants/Colors'

type PickerMode = 'date' | 'time'

export function EventDateTimeField({
  value,
  onChange,
}: {
  value: Date
  onChange: (value: Date) => void
}) {
  const [pickerMode, setPickerMode] = useState<PickerMode | null>(null)
  const [pending, setPending] = useState(value)

  const openPicker = (mode: PickerMode) => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value,
        mode,
        display: mode === 'date' ? 'calendar' : 'clock',
        minimumDate: mode === 'date' ? new Date() : undefined,
        is24Hour: true,
        onValueChange: (_event, selectedDate) => onChange(selectedDate),
      })
      return
    }

    setPending(value)
    setPickerMode(mode)
  }

  const handleIosChange = (_event: DateTimePickerEvent, selectedDate?: Date) => {
    if (selectedDate) setPending(selectedDate)
  }

  const confirmIosPicker = () => {
    onChange(pending)
    setPickerMode(null)
  }

  return (
    <View>
      <Text style={styles.label}>DATE & TIME</Text>
      <View style={styles.row}>
        <Pressable onPress={() => openPicker('date')} style={styles.button}>
          <Feather name="calendar" size={16} color={AfterhoursTheme.lime} />
          <Text style={styles.value}>
            {new Intl.DateTimeFormat('en-GB', {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            }).format(value)}
          </Text>
        </Pressable>
        <Pressable onPress={() => openPicker('time')} style={styles.button}>
          <Feather name="clock" size={16} color={AfterhoursTheme.lime} />
          <Text style={styles.value}>
            {new Intl.DateTimeFormat('en-GB', {
              hour: '2-digit',
              minute: '2-digit',
              hourCycle: 'h23',
            }).format(value)}
          </Text>
        </Pressable>
      </View>

      {Platform.OS === 'ios' && pickerMode && (
        <Modal
          visible
          transparent
          animationType="slide"
          onRequestClose={() => setPickerMode(null)}>
          <View style={styles.backdrop}>
            <Pressable
              accessibilityLabel="Cancel date and time selection"
              onPress={() => setPickerMode(null)}
              style={StyleSheet.absoluteFill}
            />
            <View style={styles.sheet}>
              <View style={styles.header}>
                <Pressable onPress={() => setPickerMode(null)}>
                  <Text style={styles.cancel}>CANCEL</Text>
                </Pressable>
                <Text style={styles.title}>{pickerMode === 'date' ? 'EVENT DATE' : 'EVENT TIME'}</Text>
                <Pressable onPress={confirmIosPicker}>
                  <Text style={styles.done}>DONE</Text>
                </Pressable>
              </View>
              <DateTimePicker
                value={pending}
                mode={pickerMode}
                display="spinner"
                minimumDate={pickerMode === 'date' ? new Date() : undefined}
                onChange={handleIosChange}
                themeVariant="dark"
                locale="en-GB"
              />
            </View>
          </View>
        </Modal>
      )}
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
  row: { flexDirection: 'row', gap: 10 },
  button: {
    flex: 1,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 12,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: 'rgba(20, 20, 20, 0.94)',
  },
  value: { color: AfterhoursTheme.textPrimary, fontSize: 14, fontWeight: '600' },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.72)' },
  sheet: {
    paddingHorizontal: 16,
    paddingBottom: 24,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surface,
  },
  header: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: AfterhoursTheme.border,
  },
  cancel: { color: AfterhoursTheme.textSecondary, fontSize: 10, fontWeight: '800' },
  done: { color: AfterhoursTheme.lime, fontSize: 10, fontWeight: '900' },
  title: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
})
