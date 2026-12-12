import { Feather } from '@expo/vector-icons'
import DateTimePicker, {
  DateTimePickerAndroid,
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker'
import React, { useState } from 'react'
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native'

import { AfterhoursTheme } from '@/constants/Colors'

type DateOfBirthFieldProps = {
  label: string
  value: string
  onChangeText: (value: string) => void
}

function parseDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date()
  const [year, month, day] = value.split('-').map(Number)
  const parsed = new Date(year, month - 1, day, 12)
  return formatDate(parsed) === value ? parsed : new Date()
}

function formatDate(value: Date) {
  const year = value.getFullYear()
  const month = String(value.getMonth() + 1).padStart(2, '0')
  const day = String(value.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function displayDate(value: string) {
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(parseDate(value))
}

export function DateOfBirthField({ label, value, onChangeText }: DateOfBirthFieldProps) {
  const [iosPickerVisible, setIosPickerVisible] = useState(false)
  const [pendingDate, setPendingDate] = useState(() => parseDate(value))

  const openPicker = () => {
    const initialDate = value ? parseDate(value) : new Date()
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: initialDate,
        mode: 'date',
        display: 'calendar',
        maximumDate: new Date(),
        onValueChange: (_event, selectedDate) => {
          onChangeText(formatDate(selectedDate))
        },
      })
      return
    }

    setPendingDate(initialDate)
    setIosPickerVisible(true)
  }

  const handleIosChange = (_event: DateTimePickerEvent, selectedDate?: Date) => {
    if (selectedDate) setPendingDate(selectedDate)
  }

  const confirmIosDate = () => {
    onChangeText(formatDate(pendingDate))
    setIosPickerVisible(false)
  }

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Choose ${label.toLowerCase()}`}
        onPress={openPicker}
        style={styles.dateButton}>
        <Feather name="calendar" size={16} color={AfterhoursTheme.lime} />
        <Text style={[styles.dateText, !value && styles.placeholder]}>
          {value ? displayDate(value) : 'Select date of birth'}
        </Text>
        <Feather name="chevron-down" size={16} color={AfterhoursTheme.textMuted} />
      </Pressable>

      {Platform.OS === 'ios' && (
        <Modal
          visible={iosPickerVisible}
          transparent
          animationType="slide"
          onRequestClose={() => setIosPickerVisible(false)}>
          <View style={styles.modalBackdrop}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cancel date selection"
              onPress={() => setIosPickerVisible(false)}
              style={StyleSheet.absoluteFill}
            />
            <View style={styles.pickerSheet}>
              <View style={styles.pickerHeader}>
                <Pressable onPress={() => setIosPickerVisible(false)} style={styles.headerButton}>
                  <Text style={styles.cancelText}>CANCEL</Text>
                </Pressable>
                <Text style={styles.pickerTitle}>DATE OF BIRTH</Text>
                <Pressable onPress={confirmIosDate} style={styles.headerButton}>
                  <Text style={styles.doneText}>DONE</Text>
                </Pressable>
              </View>
              <DateTimePicker
                value={pendingDate}
                mode="date"
                display="spinner"
                maximumDate={new Date()}
                onChange={handleIosChange}
                themeVariant="dark"
                locale="en-US"
              />
            </View>
          </View>
        </Modal>
      )}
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
  dateButton: {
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
  dateText: { color: AfterhoursTheme.textPrimary, flex: 1, fontSize: 14 },
  placeholder: { color: AfterhoursTheme.textMuted },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
  },
  pickerSheet: {
    paddingHorizontal: 16,
    paddingBottom: 24,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surface,
  },
  pickerHeader: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: AfterhoursTheme.border,
  },
  headerButton: { minWidth: 64, paddingVertical: 12 },
  cancelText: { color: AfterhoursTheme.textSecondary, fontSize: 10, fontWeight: '800' },
  doneText: { color: AfterhoursTheme.lime, fontSize: 10, fontWeight: '900', textAlign: 'right' },
  pickerTitle: { color: AfterhoursTheme.textPrimary, fontSize: 11, fontWeight: '900', letterSpacing: 0.8 },
})
