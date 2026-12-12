import { Feather } from '@expo/vector-icons'
import { router } from 'expo-router'
import type { User } from '@supabase/supabase-js'
import React, { useEffect, useState } from 'react'
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'

import { AfterhoursTheme } from '@/constants/Colors'
import {
  BusinessLocationsPicker,
  createLocationItem,
  extractUniqueCities,
  type BusinessLocationItem,
} from '@/components/profile/CountyCityPicker'
import { DateOfBirthField } from '@/components/profile/DateOfBirthField'
import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView'
import { LogoHeader } from '@/components/LogoHeader'
import { synchronizeBusinessProfile } from '@/lib/business-profile'
import { useAuth, type AccountType } from '@/lib/auth-context'
import { supabase } from '@/lib/supabase'
import { ButonPrimary } from '../ButonPrimary'
import { haptics } from '@/lib/haptics'
import { markTutorialPending } from '@/lib/tutorial'

const PrimaryButton = ButonPrimary as unknown as React.ComponentType<{
  onPress?: () => void
  children?: React.ReactNode
}>

type AuthMode = 'login' | 'register'
type Sex = 'Male' | 'Female' | 'Other / Prefer not to say'
const sexOptions: Sex[] = ['Male', 'Female', 'Other / Prefer not to say']

function formatLocalDate(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function isValidBirthDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value > formatLocalDate(new Date())) return false
  const parsed = new Date(`${value}T12:00:00`)
  return !Number.isNaN(parsed.getTime()) && formatLocalDate(parsed) === value
}

export function AuthPanel() {
  const { refreshProfile } = useAuth()
  const [mode, setMode] = useState<AuthMode>('login')
  const [accountType, setAccountType] = useState<AccountType>('user')
  const [email, setEmail] = useState('')
  const [identifier, setIdentifier] = useState('')
  const [username, setUsername] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [dateOfBirth, setDateOfBirth] = useState('')
  const [sex, setSex] = useState<Sex | null>(null)
  const [organizationName, setOrganizationName] = useState('')
  const [businessLocations, setBusinessLocations] = useState<BusinessLocationItem[]>(() => [
    createLocationItem(),
  ])
  const [busy, setBusy] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    if (errorMessage) haptics.error()
  }, [errorMessage])
  const [infoMessage, setInfoMessage] = useState<string | null>(null)

  const isRegister = mode === 'register'
  const isBusinessRegister = isRegister && accountType === 'business'

  const selectAccountType = (nextAccountType: AccountType) => {
    setAccountType(nextAccountType)
    console.log(accountType)
    console.log(nextAccountType)
    setErrorMessage(null)
  }

  const completeSignIn = async (user: User) => {
    haptics.success()
    let synchronizationError: unknown = null
    try {
      await synchronizeBusinessProfile(user)
    } catch (caught) {
      synchronizationError = caught
    }
    await refreshProfile()
    if (synchronizationError) throw synchronizationError
  }

  const handleSubmit = async () => {
    setErrorMessage(null)
    setInfoMessage(null)

    if (isRegister) {
      const cleanEmail = email.trim().toLowerCase()
      const cleanUsername = username.trim().toLowerCase()
      const cleanPhone = phone.trim().replace(/[\s()-]/g, '')

      if (!/^[a-z0-9_.]{3,24}$/.test(cleanUsername)) {
        setErrorMessage(
          'Username must be 3–24 characters: letters, numbers, underscores, or periods.'
        )
        return
      }
      if (!/^\+?[0-9]{8,15}$/.test(cleanPhone)) {
        setErrorMessage('Enter a valid phone number with 8–15 digits.')
        return
      }
      const selectedCities = extractUniqueCities(businessLocations)
      if (isBusinessRegister) {
        const cleanOrg = organizationName.trim()
        if (cleanOrg.length < 2 || cleanOrg.length > 80) {
          setErrorMessage('Organization / Venue name must be 2–80 characters.')
          return
        }
        const hasIncompleteRow = businessLocations.some((item) => !item.county || !item.city)
        if (hasIncompleteRow || selectedCities.length === 0) {
          setErrorMessage('Selectează județul și orașul pentru fiecare locație adăugată.')
          return
        }
      } else {
        if (!isValidBirthDate(dateOfBirth)) {
          setErrorMessage('Enter a valid date of birth in YYYY-MM-DD format.')
          return
        }
        if (!sex) {
          setErrorMessage('Choose a sex option to continue.')
          return
        }
      }
      if (password.length < 8) {
        setErrorMessage('Password must be at least 8 characters.')
        return
      }

      setBusy(true)
      try {
        console.warn(accountType)
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: {
              username: cleanUsername,
              phone_number: cleanPhone,
              account_type: accountType,
              organization_name: isBusinessRegister ? organizationName.trim() : null,
              county: isBusinessRegister ? businessLocations[0]?.county ?? null : null,
              activity_cities: isBusinessRegister ? selectedCities : [],
              date_of_birth: isBusinessRegister ? '1990-01-01' : dateOfBirth,
              sex: isBusinessRegister ? 'Other / Prefer not to say' : sex,
            },
          },
        })

        // New regular (non-business) accounts get the app tour on their first sign-in.
        if (!error && !isBusinessRegister && data.user) {
          await markTutorialPending(data.user.id)
        }

        if (error) {
          const likelyDuplicate =
            error.code === '23505' ||
            error.message.toLowerCase().includes('database error saving new user')
          setErrorMessage(
            likelyDuplicate
              ? 'That email, username, or phone number may already be in use.'
              : error.message
          )
        } else if (!data.session) {
          setInfoMessage(
            'Account created. To sign in immediately during development, turn off email confirmation in Supabase Auth settings.'
          )
          setIdentifier(cleanEmail)
          setMode('login')
        } else if (data.session) {
          if (isBusinessRegister) {
            if (!data.user) throw new Error('The new business account could not be loaded.')
            await completeSignIn(data.user)
          } else {
            await refreshProfile()
          }
        }
      } catch (caught) {
        setErrorMessage(caught instanceof Error ? caught.message : 'Unable to create your account.')
      } finally {
        setBusy(false)
      }
      return
    }

    const cleanIdentifier = identifier.trim()
    if (!cleanIdentifier || !password) {
      setErrorMessage('Enter your email or username and password.')
      return
    }

    setBusy(true)
    try {
      if (cleanIdentifier.includes('@')) {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: cleanIdentifier.toLowerCase(),
          password,
        })
        if (error) setErrorMessage('Invalid email/username or password.')
        else if (data.user) await completeSignIn(data.user)
        return
      }

      const { data, error } = await supabase.functions.invoke('username-login', {
        body: { identifier: cleanIdentifier, password },
      })
      if (error) {
        setErrorMessage('Username sign-in is unavailable. Deploy the username-login Edge Function.')
        return
      }

      const returnedSession = data?.session
      if (
        typeof returnedSession?.access_token !== 'string' ||
        typeof returnedSession?.refresh_token !== 'string'
      ) {
        setErrorMessage('Invalid email/username or password.')
        return
      }

      const { data: sessionData, error: sessionError } = await supabase.auth.setSession({
        access_token: returnedSession.access_token,
        refresh_token: returnedSession.refresh_token,
      })
      if (sessionError) setErrorMessage('Unable to complete sign-in. Please try again.')
      else if (sessionData.session) await completeSignIn(sessionData.session.user)
    } catch (caught) {
      setErrorMessage(caught instanceof Error ? caught.message : 'Unable to sign in.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <KeyboardAwareScrollView
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}>
        <View style={styles.content}>
          <Pressable onPress={() => router.replace('/(tabs)')} style={styles.backLink}>
            <Feather name="arrow-left" size={16} color={AfterhoursTheme.textSecondary} />
            <Text style={styles.backText}>Back to exploring</Text>
          </Pressable>

          <View style={styles.brandRow}>
            <LogoHeader />
          </View>

          <Text style={styles.eyebrow}>YOUR NIGHT, YOUR CALL</Text>
          <Text style={styles.title}>{isRegister ? 'JOIN THE CROWD' : 'WELCOME BACK'}</Text>
          <Text style={styles.subtitle}>
            {isRegister
              ? 'Create your account to vote, collect points, and shape the nights ahead.'
              : 'Sign in to vote, collect points, and manage your profile.'}
          </Text>

          <View style={styles.modeSwitch}>
            {(['login', 'register'] as const).map((nextMode) => (
              <Pressable
                key={nextMode}
                onPress={() => {
                  haptics.selection()
                  setMode(nextMode)
                  setErrorMessage(null)
                  setInfoMessage(null)
                }}
                style={[styles.modeButton, mode === nextMode && styles.modeButtonActive]}>
                <Text style={[styles.modeText, mode === nextMode && styles.modeTextActive]}>
                  {nextMode === 'login' ? 'LOG IN' : 'REGISTER'}
                </Text>
              </Pressable>
            ))}
          </View>

          {isRegister ? (
            <>
              <Text style={styles.fieldLabel}>ACCOUNT TYPE</Text>
              <View
                accessibilityRole="radiogroup"
                accessibilityLabel="Account type"
                style={styles.accountTypeGrid}>
                <Pressable
                  accessibilityRole="radio"
                  accessibilityState={{ checked: accountType === 'user' }}
                  onPress={() => selectAccountType('user')}
                  style={[
                    styles.accountTypeCard,
                    accountType === 'user' && styles.accountTypeCardActive,
                  ]}>
                  <Feather
                    name="user"
                    size={16}
                    color={accountType === 'user' ? AfterhoursTheme.lime : AfterhoursTheme.textSecondary}
                  />
                  <Text
                    style={[
                      styles.accountTypeTitle,
                      accountType === 'user' && styles.accountTypeTitleActive,
                    ]}>
                    USER
                  </Text>
                  <Text style={styles.accountTypeDesc}>
                    Vote for artists, gather points and engage!
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    setAccountType('business')
                    setErrorMessage(null)
                  }}
                  style={[
                    styles.accountTypeCard,
                    accountType === 'business' && styles.accountTypeCardActive,
                  ]}>
                  <Feather
                    name="briefcase"
                    size={16}
                    color={
                      accountType === 'business' ? AfterhoursTheme.lime : AfterhoursTheme.textSecondary
                    }
                  />
                  <Text
                    style={[
                      styles.accountTypeTitle,
                      accountType === 'business' && styles.accountTypeTitleActive,
                    ]}>
                    BUSINESS
                  </Text>
                  <Text style={styles.accountTypeDesc}>
                    Involve in the events located in the area of your business!
                  </Text>
                </Pressable>
              </View>

              <FormField
                label={isBusinessRegister ? 'HANDLE / USERNAME' : 'USERNAME'}
                placeholder={isBusinessRegister ? 'control.club' : 'your.name'}
                value={username}
                onChangeText={setUsername}
                autoCapitalize="none"
                maxLength={24}
              />
              {isBusinessRegister ? (
                <FormField
                  label="ORGANIZATION / VENUE NAME"
                  placeholder="Ex: Control Club, Expirat, Afterhours Events"
                  value={organizationName}
                  onChangeText={setOrganizationName}
                  maxLength={80}
                />
              ) : null}
              <FormField
                label="EMAIL"
                placeholder="you@example.com"
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                maxLength={254}
              />
              <FormField
                label="PHONE NUMBER"
                placeholder="+40 700 000 000"
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
              />
              <FormField
                label="PASSWORD"
                placeholder="At least 8 characters"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                maxLength={128}
              />

              {isBusinessRegister ? (
                <BusinessLocationsPicker
                  locations={businessLocations}
                  onChange={setBusinessLocations}
                />
              ) : (
                <>
                  <DateOfBirthField
                    label="DATE OF BIRTH"
                    value={dateOfBirth}
                    onChangeText={setDateOfBirth}
                  />

                  <Text style={styles.fieldLabel}>SEX</Text>
                  <View style={styles.sexOptions}>
                    {sexOptions.map((option) => (
                      <Pressable
                        key={option}
                        onPress={() => setSex(option)}
                        style={[styles.sexOption, sex === option && styles.sexOptionActive]}>
                        <Text style={[styles.sexText, sex === option && styles.sexTextActive]}>
                          {option}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              )}
            </>
          ) : (
            <>
              <FormField
                label="EMAIL OR USERNAME"
                placeholder="Email address or username"
                value={identifier}
                onChangeText={setIdentifier}
                autoCapitalize="none"
              />
              <FormField
                label="PASSWORD"
                placeholder="Your password"
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                maxLength={128}
              />
            </>
          )}

          {errorMessage && <Text style={styles.errorText}>{errorMessage}</Text>}
          {infoMessage && <Text style={styles.infoText}>{infoMessage}</Text>}

          <PrimaryButton onPress={busy ? undefined : handleSubmit}>
            <Text style={styles.submitText}>
              {busy ? 'PLEASE WAIT...' : isRegister ? 'CREATE ACCOUNT' : 'LOG IN'}
            </Text>
            <Feather name="arrow-up-right" size={18} color={AfterhoursTheme.textDark} />
          </PrimaryButton>

          <Text style={styles.terms}>
            Your password is securely handled by Supabase Auth. It is never stored in the profile
            table.
          </Text>
        </View>
    </KeyboardAwareScrollView>
  )
}

type FormFieldProps = {
  label: string
  placeholder: string
  value: string
  onChangeText: (value: string) => void
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters'
  keyboardType?: 'default' | 'email-address' | 'phone-pad'
  secureTextEntry?: boolean
  maxLength?: number
}

function FormField({
  label,
  placeholder,
  value,
  onChangeText,
  autoCapitalize = 'sentences',
  keyboardType = 'default',
  secureTextEntry = false,
  maxLength,
}: FormFieldProps) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        style={styles.input}
        placeholder={placeholder}
        placeholderTextColor={AfterhoursTheme.textMuted}
        value={value}
        onChangeText={onChangeText}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        keyboardType={keyboardType}
        secureTextEntry={secureTextEntry}
        maxLength={maxLength}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scrollContent: { flexGrow: 1, paddingBottom: 28 },
  content: { width: '100%', maxWidth: 460, alignSelf: 'center', paddingHorizontal: 22 },
  backLink: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingVertical: 8, marginTop: 4 },
  backText: { color: AfterhoursTheme.textSecondary, fontSize: 13, fontWeight: '600' },
  brandRow: { flexDirection: 'row', alignItems: 'center', marginTop: 18 },
  eyebrow: { color: AfterhoursTheme.lime, fontSize: 10, fontWeight: '800', letterSpacing: 1.7, marginTop: 34 },
  title: { color: AfterhoursTheme.textPrimary, fontSize: 30, fontWeight: '900', letterSpacing: -0.5, marginTop: 7 },
  subtitle: { color: AfterhoursTheme.textSecondary, fontSize: 14, lineHeight: 21, marginTop: 8, marginBottom: 20 },
  modeSwitch: {
    flexDirection: 'row',
    padding: 4,
    backgroundColor: AfterhoursTheme.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    marginBottom: 20,
  },
  modeButton: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 9 },
  modeButtonActive: { backgroundColor: AfterhoursTheme.lime },
  modeText: { color: AfterhoursTheme.textSecondary, fontSize: 11, fontWeight: '800', letterSpacing: 0.7 },
  modeTextActive: { color: AfterhoursTheme.textDark },
  accountTypeGrid: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  accountTypeCard: {
    flex: 1,
    gap: 5,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: 'rgba(20, 20, 20, 0.94)',
  },
  accountTypeCardActive: {
    borderColor: AfterhoursTheme.lime,
    backgroundColor: 'rgba(212, 255, 0, 0.08)',
  },
  accountTypeTitle: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.7,
    marginTop: 2,
  },
  accountTypeTitleActive: { color: AfterhoursTheme.lime },
  accountTypeDesc: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 11,
    lineHeight: 15,
  },
  field: { marginBottom: 14 },
  fieldLabel: { color: AfterhoursTheme.textSecondary, fontSize: 10, fontWeight: '800', letterSpacing: 1, marginBottom: 7 },
  input: {
    height: 48,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: 'rgba(20, 20, 20, 0.94)',
    color: AfterhoursTheme.textPrimary,
    paddingHorizontal: 14,
    fontSize: 14,
  },
  sexOptions: { gap: 8 },
  sexOption: {
    minHeight: 42,
    justifyContent: 'center',
    paddingHorizontal: 13,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    backgroundColor: 'rgba(20, 20, 20, 0.94)',
    marginBottom: 12
  },
  sexOptionActive: { borderColor: AfterhoursTheme.lime, backgroundColor: 'rgba(212, 255, 0, 0.08)' },
  sexText: { color: AfterhoursTheme.textSecondary, fontSize: 13, fontWeight: '600' },
  sexTextActive: { color: AfterhoursTheme.lime },
  errorText: {
    color: '#FF8787',
    backgroundColor: 'rgba(255, 80, 80, 0.1)',
    borderRadius: 9,
    padding: 11,
    marginTop: 2,
    marginBottom: 12,
    fontSize: 12,
    lineHeight: 18,
  },
  infoText: {
    color: AfterhoursTheme.lime,
    backgroundColor: 'rgba(212, 255, 0, 0.08)',
    borderRadius: 9,
    padding: 11,
    marginTop: 2,
    fontSize: 12,
    lineHeight: 18,
  },
  submitButton: {
    minHeight: 52,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    borderRadius: 13,
    backgroundColor: AfterhoursTheme.lime,
    marginTop: 16,
  },
  submitPressed: { backgroundColor: AfterhoursTheme.limePressed },
  submitDisabled: { opacity: 0.7 },
  submitText: { color: AfterhoursTheme.textDark, fontSize: 12, fontWeight: '900', letterSpacing: 1 },
  terms: { color: AfterhoursTheme.textMuted, fontSize: 11, lineHeight: 17, textAlign: 'center', marginTop: 16 },
})
