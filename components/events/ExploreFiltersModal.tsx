import { Feather } from '@expo/vector-icons'
import React, { useEffect, useState } from 'react'
import { useRouter } from 'expo-router'
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'

import { AfterhoursTheme } from '@/constants/Colors'

import { ExploreStartDateField } from './ExploreStartDateField'
import { ButonSecondary } from '../ButonSecondary'
import { ButonPrimary } from '../ButonPrimary'

import { supabase } from '@/lib/supabase'
import { router } from 'expo-router'
import { haptics } from '@/lib/haptics'

export type MusicGenre = {
  id: number
  genre: string
}

export type ExploreFiltersState = {
  startDate: Date | null
  minPrice: string
  genres: MusicGenre[]
}

export const DEFAULT_EXPLORE_FILTERS: ExploreFiltersState = {
  startDate: null,
  minPrice: '',
  genres: [],
}

const PRICE_PRESETS = [
  { label: 'ANY', value: '' },
  { label: '0 RON', value: '0' },
  { label: '30+ RON', value: '30' },
  { label: '50+ RON', value: '50' },
  { label: '100+ RON', value: '100' },
  { label: '150+ RON', value: '150' },
] as const

function startOfDay(date: Date) {
  const copy = new Date(date)
  copy.setHours(0, 0, 0, 0)
  return copy
}

function getToday() {
  return startOfDay(new Date())
}

function getTomorrow() {
  const date = getToday()
  date.setDate(date.getDate() + 1)
  return date
}

function getWeekendStart() {
  const date = getToday()
  const day = date.getDay() // 0 Sun, 5 Fri, 6 Sat
  if (day === 5 || day === 6 || day === 0) return date
  date.setDate(date.getDate() + (5 - day))
  return date
}

function isSameCalendarDay(first: Date | null, second: Date) {
  if (!first) return false
  return (
    first.getFullYear() === second.getFullYear() &&
    first.getMonth() === second.getMonth() &&
    first.getDate() === second.getDate()
  )
}

export function formatFilterStartDate(date: Date) {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
  }).format(date)
}

export function countActiveFilters(filters: ExploreFiltersState) {
  let count = 0
  if (filters.startDate) count += 1
  if (filters.minPrice.trim() !== '') count += 1
  if (filters.genres.length > 0) count += 1
  return count
}

interface ExploreFiltersModalProps {
  visible: boolean
  filters: ExploreFiltersState
  onClose: () => void
  onApply: (nextFilters: ExploreFiltersState) => void
}

/**
 * Bottom-sheet modal for configuring Explore event filters (start date, minimum price, music genre).
 */
export function ExploreFiltersModal({
  visible,
  filters,
  onClose,
  onApply,
}: ExploreFiltersModalProps) {
  const [draft, setDraft] = useState<ExploreFiltersState>(filters)
  const [musicGenres, setMusicGenres] = useState<MusicGenre[]>([])

  useEffect(() => {
    let active = true
    supabase
      .from('genres')
      .select('id, genre')
      .order('id', { ascending: true })
      .then(({ data, error }) => {
        if (!active || error || !data) return
        setMusicGenres(data as MusicGenre[])
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (visible) {
      setDraft({
        startDate: filters.startDate ? new Date(filters.startDate) : null,
        minPrice: filters.minPrice,
        genres: [...filters.genres],
      })
    }
  }, [visible, filters])

  const draftCount = countActiveFilters(draft)
  const today = getToday()
  const tomorrow = getTomorrow()
  const weekend = getWeekendStart()

  const datePresets = [
    { key: 'any', label: 'ANYTIME', date: null as Date | null },
    { key: 'today', label: 'TODAY', date: today },
    { key: 'tomorrow', label: 'TOMORROW', date: tomorrow },
    { key: 'weekend', label: 'THIS WEEKEND', date: weekend },
  ]

  const toggleGenre = (genre: MusicGenre) => {
    haptics.selection()
    setDraft((current) => {
      const exists = current.genres.some((item) => item.id === genre.id)
      return {
        ...current,
        genres: exists
          ? current.genres.filter((item) => item.id !== genre.id)
          : [...current.genres, genre],
      }
    })
  }

  const handlePriceChange = (raw: string) => {
    const digitsOnly = raw.replace(/[^0-9]/g, '')
    setDraft((current) => ({ ...current, minPrice: digitsOnly }))
  }

  const handleReset = () => {
    haptics.light()
    setDraft(DEFAULT_EXPLORE_FILTERS)
  }

  const handleApply = () => {
    haptics.medium()
    onApply({
      startDate: draft.startDate,
      minPrice: draft.minPrice.trim(),
      genres: draft.genres,
    })
    onClose()
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.backdrop}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close filters"
          onPress={onClose}
          style={StyleSheet.absoluteFill}
        />

        <View style={styles.sheet}>
          <View style={styles.handleBar} />

          <View style={styles.header}>
            <View>
              <Text style={styles.eyebrow}>REFINE THE NIGHT</Text>
              <Text style={styles.headerTitle}>FILTER EVENTS</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close filter sheet"
              hitSlop={10}
              onPress={onClose}
              style={styles.closeButton}>
              <Feather name="x" size={18} color={AfterhoursTheme.textPrimary} />
            </Pressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.scrollContent}>
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <View style={styles.sectionTitleRow}>
                  <Feather name="calendar" size={14} color={AfterhoursTheme.lime} />
                  <Text style={styles.sectionTitle}>START DATE</Text>
                </View>
                {draft.startDate ? (
                  <Pressable onPress={() => {
                    haptics.selection()
                    setDraft((c) => ({ ...c, startDate: null }))
                  }}>
                    <Text style={styles.clearLink}>CLEAR</Text>
                  </Pressable>
                ) : null}
              </View>

              <View style={styles.chipRow}>
                {datePresets.map((preset) => {
                  const selected =
                    preset.date === null
                      ? draft.startDate === null
                      : isSameCalendarDay(draft.startDate, preset.date)
                  return (
                    <Pressable
                      key={preset.key}
                      onPress={() => {
                    haptics.selection()
                    setDraft((c) => ({ ...c, startDate: preset.date }))
                  }}
                      style={[styles.chip, selected && styles.chipSelected]}>
                      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                        {preset.label}
                      </Text>
                    </Pressable>
                  )
                })}
              </View>

              <View style={styles.datePickerWrap}>
                <ExploreStartDateField
                  value={draft.startDate}
                  onChange={(startDate) => setDraft((c) => ({ ...c, startDate }))}
                />
              </View>
            </View>

            <View style={styles.divider} />

            {/* <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <View style={styles.sectionTitleRow}>
                  <Feather name="tag" size={14} color={AfterhoursTheme.lime} />
                  <Text style={styles.sectionTitle}>MINIMUM PRICE</Text>
                </View>
                {draft.minPrice !== '' ? (
                  <Pressable onPress={() => {
                    haptics.selection()
                    setDraft((c) => ({ ...c, minPrice: '' }))
                  }}>
                    <Text style={styles.clearLink}>CLEAR</Text>
                  </Pressable>
                ) : null}
              </View>

              <View style={styles.priceInputRow}>
                <TextInput
                  value={draft.minPrice}
                  onChangeText={handlePriceChange}
                  placeholder="Enter minimum ticket price"
                  placeholderTextColor={AfterhoursTheme.textMuted}
                  keyboardType="numeric"
                  maxLength={5}
                  style={styles.priceInput}
                />
                <View style={styles.currencyBadge}>
                  <Text style={styles.currencyText}>RON</Text>
                </View>
              </View>

              <View style={styles.chipRow}>
                {PRICE_PRESETS.map((preset) => {
                  const selected = draft.minPrice === preset.value
                  return (
                    <Pressable
                      key={preset.label}
                      onPress={() => {
                    haptics.selection()
                    setDraft((c) => ({ ...c, minPrice: preset.value }))
                  }}
                      style={[styles.chip, selected && styles.chipSelected]}>
                      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                        {preset.label}
                      </Text>
                    </Pressable>
                  )
                })}
              </View>
            </View>

            <View style={styles.divider} /> */}

            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <View style={styles.sectionTitleRow}>
                  <Feather name="music" size={14} color={AfterhoursTheme.lime} />
                  <Text style={styles.sectionTitle}>MUSIC GENRE</Text>
                </View>
                {draft.genres.length > 0 ? (
                  <Pressable onPress={() => {
                    haptics.selection()
                    setDraft((c) => ({ ...c, genres: [] }))
                  }}>
                    <Text style={styles.clearLink}>CLEAR ({draft.genres.length})</Text>
                  </Pressable>
                ) : null}
              </View>

              <View style={styles.chipRow}>
                <Pressable
                  onPress={() => {
                    haptics.selection()
                    setDraft((c) => ({ ...c, genres: [] }))
                  }}
                  style={[styles.chip, draft.genres.length === 0 && styles.chipSelected]}>
                  <Text
                    style={[
                      styles.chipText,
                      draft.genres.length === 0 && styles.chipTextSelected,
                    ]}>
                    ALL GENRES
                  </Text>
                </Pressable>
                {musicGenres.map((genre) => {
                  const selected = draft.genres.some((item) => item.id === genre.id)
                  return (
                    <Pressable
                      key={genre.id}
                      onPress={() => toggleGenre(genre)}
                      style={[styles.chip, selected && styles.chipSelected]}>
                      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                        {String(genre.genre ?? '').toUpperCase()}
                      </Text>
                    </Pressable>
                  )
                })}
              </View>
            </View>
          </ScrollView>

          <View style={styles.footer}>
            <ButonSecondary onPress={handleReset} text="reset"/>
            <ButonPrimary onPress={handleApply} text={draftCount > 0 ? `APPLY FILTERS (${draftCount})` : 'APPLY FILTERS'}/>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.74)',
  },
  sheet: {
    width: '100%',
    maxWidth: 520,
    maxHeight: '88%',
    alignSelf: 'center',
    backgroundColor: AfterhoursTheme.surface,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: AfterhoursTheme.border,
    paddingTop: 10,
  },
  handleBar: {
    width: 40,
    height: 4,
    borderRadius: 99,
    backgroundColor: AfterhoursTheme.border,
    alignSelf: 'center',
    marginBottom: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: AfterhoursTheme.border,
  },
  eyebrow: {
    color: AfterhoursTheme.lime,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  headerTitle: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: -0.3,
    marginTop: 2,
  },
  closeButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AfterhoursTheme.surfaceElevated,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingVertical: 18,
    gap: 18,
  },
  section: {
    gap: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.9,
  },
  clearLink: {
    color: AfterhoursTheme.lime,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surfaceElevated,
  },
  chipSelected: {
    backgroundColor: AfterhoursTheme.lime,
    borderColor: AfterhoursTheme.lime,
  },
  chipText: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  chipTextSelected: {
    color: AfterhoursTheme.textDark,
    fontWeight: '900',
  },
  datePickerWrap: {
    marginTop: 2,
  },
  priceInputRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: 'rgba(20, 20, 20, 0.94)',
    paddingLeft: 13,
    paddingRight: 8,
    gap: 10,
  },
  priceInput: {
    flex: 1,
    color: AfterhoursTheme.textPrimary,
    fontSize: 14,
    paddingVertical: 11,
  },
  currencyBadge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: AfterhoursTheme.surfaceElevated,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
  },
  currencyText: {
    color: AfterhoursTheme.lime,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  divider: {
    height: 1,
    backgroundColor: AfterhoursTheme.border,
  },
  footer: {
    display: "flex",
    flexDirection: 'row',
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 24,
    borderTopWidth: 1,
    borderTopColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surface,
  },
  resetButton: {
    minHeight: 48,
    paddingHorizontal: 18,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surfaceElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetButtonText: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  applyButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: 12,
    backgroundColor: AfterhoursTheme.lime,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  applyButtonText: {
    color: AfterhoursTheme.textDark,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  disabledAction: {
    opacity: 0.45,
  },
})
