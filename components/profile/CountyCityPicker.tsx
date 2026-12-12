import { Feather } from '@expo/vector-icons'
import React, { useMemo, useState } from 'react'
import {
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'

import { AfterhoursTheme } from '@/constants/Colors'
import {
  ROMANIAN_COUNTIES,
  findCountyByName,
  findCountyForCity,
  normalizeCityName,
} from '@/lib/cities'

export type BusinessLocationItem = {
  id: string
  county: string
  city: string
}

let nextLocationRowId = 1

export function createLocationItem(county = '', city = ''): BusinessLocationItem {
  return {
    id: `loc-${Date.now()}-${nextLocationRowId++}`,
    county,
    city,
  }
}

export function citiesToLocationItems(cities: string[]): BusinessLocationItem[] {
  if (cities.length === 0) return [createLocationItem()]
  return cities.map((city) =>
    createLocationItem(findCountyForCity(city)?.name ?? '', city)
  )
}

export function extractUniqueCities(locations: BusinessLocationItem[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of locations) {
    const cleanCity = item.city.trim()
    if (!cleanCity) continue
    const key = normalizeCityName(cleanCity)
    if (!seen.has(key)) {
      seen.add(key)
      result.push(cleanCity)
    }
  }
  return result
}

export interface CountyCityPickerProps {
  county: string
  city: string
  onChangeCounty: (countyName: string, cityName: string) => void
  onChangeCity: (cityName: string) => void
  countyLabel?: string
  cityLabel?: string
}

type DropdownOption = {
  value: string
  label: string
  badge?: string
}

/**
 * Two linked searchable dropdowns for choosing a Romanian County (Județ)
 * and one of its official Cities (Oraș / Municipiu).
 */
export function CountyCityPicker({
  county,
  city,
  onChangeCounty,
  onChangeCity,
  countyLabel = 'JUDEȚ',
  cityLabel = 'ORAȘ',
}: CountyCityPickerProps) {
  const [openMenu, setOpenMenu] = useState<'county' | 'city' | null>(null)
  const [searchQuery, setSearchQuery] = useState('')

  const selectedCountyDef = useMemo(() => findCountyByName(county), [county])

  const countyOptions = useMemo<DropdownOption[]>(
    () =>
      ROMANIAN_COUNTIES.map((item) => ({
        value: item.name,
        label: item.name,
        badge: item.code,
      })),
    []
  )

  const cityOptions = useMemo<DropdownOption[]>(() => {
    if (!selectedCountyDef) return []
    return selectedCountyDef.cities.map((cityName) => ({
      value: cityName,
      label: cityName,
    }))
  }, [selectedCountyDef])

  const activeOptions = openMenu === 'county' ? countyOptions : cityOptions

  const filteredOptions = useMemo(() => {
    const cleanQuery = normalizeCityName(searchQuery)
    if (!cleanQuery) return activeOptions
    return activeOptions.filter((option) => {
      const matchLabel = normalizeCityName(option.label).includes(cleanQuery)
      const matchBadge = option.badge
        ? normalizeCityName(option.badge).includes(cleanQuery)
        : false
      return matchLabel || matchBadge
    })
  }, [activeOptions, searchQuery])

  const openDropdown = (menu: 'county' | 'city') => {
    if (menu === 'city' && !selectedCountyDef) return
    setSearchQuery('')
    setOpenMenu(menu)
  }

  const closeDropdown = () => {
    setOpenMenu(null)
    setSearchQuery('')
  }

  const handleSelectOption = (optionValue: string) => {
    if (openMenu === 'county') {
      const nextCounty = findCountyByName(optionValue)
      const nextCity =
        nextCounty?.cities.length === 1
          ? nextCounty.cities[0]
          : nextCounty?.cities.includes(city)
            ? city
            : ''
      onChangeCounty(optionValue, nextCity)
    } else if (openMenu === 'city') {
      onChangeCity(optionValue)
    }
    closeDropdown()
  }

  return (
    <View style={styles.wrapper}>
      <View style={styles.field}>
        <Text style={styles.label}>{countyLabel}</Text>
        <Pressable
          onPress={() => openDropdown('county')}
          accessibilityRole="button"
          accessibilityLabel="Selectează județul"
          style={({ pressed }) => [styles.trigger, pressed && styles.triggerPressed]}>
          <View style={styles.triggerLeft}>
            <Feather
              name="map"
              size={15}
              color={county ? AfterhoursTheme.lime : AfterhoursTheme.textMuted}
            />
            <Text style={[styles.triggerText, !county && styles.placeholderText]}>
              {county || 'Select the county...'}
            </Text>
          </View>
          <Feather name="chevron-down" size={16} color={AfterhoursTheme.textSecondary} />
        </Pressable>
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>{cityLabel}</Text>
        <Pressable
          disabled={!selectedCountyDef}
          onPress={() => openDropdown('city')}
          accessibilityRole="button"
          accessibilityLabel="Selectează orașul"
          style={({ pressed }) => [
            styles.trigger,
            !selectedCountyDef && styles.triggerDisabled,
            pressed && selectedCountyDef && styles.triggerPressed,
          ]}>
          <View style={styles.triggerLeft}>
            <Feather
              name="map-pin"
              size={15}
              color={city ? AfterhoursTheme.lime : AfterhoursTheme.textMuted}
            />
            <Text style={[styles.triggerText, !city && styles.placeholderText]}>
              {!selectedCountyDef
                ? 'Select the county first'
                : city || 'Select the city...'}
            </Text>
          </View>
          <Feather name="chevron-down" size={16} color={AfterhoursTheme.textSecondary} />
        </Pressable>
      </View>

      <Modal
        visible={openMenu !== null}
        transparent
        animationType="fade"
        onRequestClose={closeDropdown}>
        {/* Shrinks with the keyboard so the result list stays above it while searching */}
        <KeyboardAvoidingView behavior="padding" style={styles.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={closeDropdown} />
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View style={styles.modalTitleWrap}>
                <Text style={styles.modalEyebrow}>
                  {openMenu === 'county' ? 'ROMÂNIA · 42 JUDEȚE' : `JUDEȚUL ${county.toUpperCase()}`}
                </Text>
                <Text style={styles.modalTitle}>
                  {openMenu === 'county' ? 'Selectează județul' : 'Selectează orașul'}
                </Text>
              </View>
              <Pressable
                onPress={closeDropdown}
                accessibilityRole="button"
                accessibilityLabel="Închide"
                style={styles.closeButton}>
                <Feather name="x" size={18} color={AfterhoursTheme.textPrimary} />
              </Pressable>
            </View>

            <View style={styles.searchWrap}>
              <Feather name="search" size={15} color={AfterhoursTheme.textMuted} />
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder={
                  openMenu === 'county' ? 'Caută județ (ex: Cluj, Brașov)...' : 'Caută oraș...'
                }
                placeholderTextColor={AfterhoursTheme.textMuted}
                autoCorrect={false}
                style={styles.searchInput}
              />
              {searchQuery ? (
                <Pressable onPress={() => setSearchQuery('')}>
                  <Feather name="x-circle" size={15} color={AfterhoursTheme.textMuted} />
                </Pressable>
              ) : null}
            </View>

            <FlatList
              data={filteredOptions}
              keyExtractor={(item) => item.value}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              style={styles.list}
              ListEmptyComponent={
                <View style={styles.emptyBox}>
                  <Text style={styles.emptyText}>Niciun rezultat găsit.</Text>
                </View>
              }
              renderItem={({ item }) => {
                const isSelected =
                  openMenu === 'county' ? county === item.value : city === item.value
                return (
                  <Pressable
                    onPress={() => handleSelectOption(item.value)}
                    style={({ pressed }) => [
                      styles.optionRow,
                      isSelected && styles.optionRowSelected,
                      pressed && styles.optionRowPressed,
                    ]}>
                    <View style={styles.optionLeft}>
                      {item.badge ? (
                        <View
                          style={[
                            styles.codeBadge,
                            isSelected && styles.codeBadgeSelected,
                          ]}>
                          <Text
                            style={[
                              styles.codeBadgeText,
                              isSelected && styles.codeBadgeTextSelected,
                            ]}>
                            {item.badge}
                          </Text>
                        </View>
                      ) : null}
                      <Text
                        style={[
                          styles.optionText,
                          isSelected && styles.optionTextSelected,
                        ]}>
                        {item.label}
                      </Text>
                    </View>
                    {isSelected ? (
                      <Feather name="check" size={16} color={AfterhoursTheme.lime} />
                    ) : null}
                  </Pressable>
                )
              }}
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  )
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 14,
  },
  field: {},
  label: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    marginBottom: 7,
  },
  trigger: {
    height: 48,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: 'rgba(20, 20, 20, 0.94)',
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  triggerPressed: {
    borderColor: AfterhoursTheme.lime,
  },
  triggerDisabled: {
    opacity: 0.55,
  },
  triggerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  triggerText: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  placeholderText: {
    color: AfterhoursTheme.textMuted,
    fontWeight: '400',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '78%',
    backgroundColor: AfterhoursTheme.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    padding: 16,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  modalTitleWrap: {
    flex: 1,
    gap: 2,
  },
  modalEyebrow: {
    color: AfterhoursTheme.lime,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
  },
  modalTitle: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 18,
    fontWeight: '900',
  },
  closeButton: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: AfterhoursTheme.surfaceElevated,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchWrap: {
    height: 44,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: AfterhoursTheme.surfaceElevated,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    color: AfterhoursTheme.textPrimary,
    fontSize: 14,
  },
  list: {
    flexGrow: 0,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 10,
    marginBottom: 4,
  },
  optionRowSelected: {
    backgroundColor: 'rgba(212, 255, 0, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.35)',
  },
  optionRowPressed: {
    backgroundColor: AfterhoursTheme.surfaceElevated,
  },
  optionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  codeBadge: {
    minWidth: 30,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: AfterhoursTheme.surfaceElevated,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    alignItems: 'center',
  },
  codeBadgeSelected: {
    backgroundColor: AfterhoursTheme.lime,
    borderColor: AfterhoursTheme.lime,
  },
  codeBadgeText: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 10,
    fontWeight: '900',
  },
  codeBadgeTextSelected: {
    color: AfterhoursTheme.textDark,
  },
  optionText: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  optionTextSelected: {
    color: AfterhoursTheme.lime,
    fontWeight: '800',
  },
  emptyBox: {
    paddingVertical: 24,
    alignItems: 'center',
  },
  emptyText: {
    color: AfterhoursTheme.textMuted,
    fontSize: 13,
  },
  multiWrap: {
    gap: 12,
    marginBottom: 14,
  },
  multiHeader: {
    gap: 3,
  },
  multiTitle: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  multiSubtitle: {
    color: AfterhoursTheme.textMuted,
    fontSize: 11,
    lineHeight: 16,
  },
  locationCard: {
    backgroundColor: 'rgba(20, 20, 20, 0.72)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    padding: 12,
  },
  locationCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  locationBadge: {
    color: AfterhoursTheme.lime,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.9,
  },
  removeRowButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 136, 136, 0.1)',
  },
  removeRowText: {
    color: '#FF8888',
    fontSize: 10,
    fontWeight: '800',
  },
  addLocationButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 44,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: 'rgba(212, 255, 0, 0.5)',
    backgroundColor: 'rgba(212, 255, 0, 0.08)',
    paddingHorizontal: 14,
  },
  addLocationButtonPressed: {
    opacity: 0.8,
  },
  addLocationIcon: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: AfterhoursTheme.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addLocationText: {
    color: AfterhoursTheme.lime,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
})

/**
 * Multi-location editor with linked County + City dropdowns and a "+" button
 * to add additional counties & cities.
 */
export function BusinessLocationsPicker({
  locations,
  onChange,
  title = 'OPERATING CITIES',
  subtitle = 'Select the county and the city. Click on + to add more cities',
}: {
  locations: BusinessLocationItem[]
  onChange: (next: BusinessLocationItem[]) => void
  title?: string
  subtitle?: string
}) {
  const handleUpdate = (id: string, patch: Partial<BusinessLocationItem>) => {
    onChange(locations.map((item) => (item.id === id ? { ...item, ...patch } : item)))
  }

  const handleAddRow = () => {
    onChange([...locations, createLocationItem()])
  }

  const handleRemoveRow = (id: string) => {
    if (locations.length <= 1) return
    onChange(locations.filter((item) => item.id !== id))
  }

  return (
    <View style={styles.multiWrap}>
      <View style={styles.multiHeader}>
        <Text style={styles.multiTitle}>{title}</Text>
        <Text style={styles.multiSubtitle}>{subtitle}</Text>
      </View>

      {locations.map((item, index) => (
        <View key={item.id} style={styles.locationCard}>
          {locations.length > 1 ? (
            <View style={styles.locationCardHeader}>
              <Text style={styles.locationBadge}>LOCATION #{index + 1}</Text>
              <Pressable
                onPress={() => handleRemoveRow(item.id)}
                accessibilityRole="button"
                accessibilityLabel={`Elimină locația ${index + 1}`}
                style={styles.removeRowButton}>
                <Feather name="trash-2" size={12} color="#FF8888" />
                <Text style={styles.removeRowText}>DELETE</Text>
              </Pressable>
            </View>
          ) : null}

          <CountyCityPicker
            county={item.county}
            city={item.city}
            onChangeCounty={(county, city) => handleUpdate(item.id, { county, city })}
            onChangeCity={(city) => handleUpdate(item.id, { city })}
          />
        </View>
      ))}

      <Pressable
        onPress={handleAddRow}
        accessibilityRole="button"
        accessibilityLabel="Add more counties and cities"
        style={({ pressed }) => [
          styles.addLocationButton,
          pressed && styles.addLocationButtonPressed,
        ]}>
        <View style={styles.addLocationIcon}>
          <Feather name="plus" size={14} color={AfterhoursTheme.textDark} />
        </View>
        <Text style={styles.addLocationText}>ADD COUNTY AND CITY</Text>
      </Pressable>
    </View>
  )
}
