import { Feather } from '@expo/vector-icons'
import { decode } from 'base64-arraybuffer'
import * as ImagePicker from 'expo-image-picker'
import { router } from 'expo-router'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  ActivityIndicator,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'

import { AfterhoursTheme } from '@/constants/Colors'
import { EventSuccessToast } from '@/components/events/EventSuccessToast'
import { useAuth } from '@/lib/auth-context'
import type { EventQuestion, MapCoordinate } from '@/lib/events'
import { supabase } from '@/lib/supabase'

import { KeyboardAwareScrollView } from '@/components/KeyboardAwareScrollView'
import { EventDateTimeField } from './EventDateTimeField'
import { EventMapPicker } from './EventMapPicker'
import { haptics } from '@/lib/haptics'

type QuestionDraft = {
  prompt: string
  type: EventQuestion['type']
  options: string
}

type Genre = {
  id: number
  genre: string
}

const emptyQuestion: QuestionDraft = { prompt: '', type: 'text', options: '' }
const defaultCoordinate: MapCoordinate = { latitude: 44.4268, longitude: 26.1025 }
const EVENT_CREATION_COST = 100

export function EventCreatePanel() {
  const { session, profile, isLoading } = useAuth()
  const [artist, setArtist] = useState('')
  const [venue, setVenue] = useState('')
  const [details, setDetails] = useState('')
  const [genres, setGenres] = useState<Genre[]>([])
  const [selectedGenreId, setSelectedGenreId] = useState<number | null>(null)
  const [genresLoading, setGenresLoading] = useState(true)
  const [genreLoadError, setGenreLoadError] = useState<string | null>(null)
  const [eventDate, setEventDate] = useState(() => new Date(Date.now() + 7 * 24 * 60 * 60 * 1000))
  const [coordinate, setCoordinate] = useState<MapCoordinate>(defaultCoordinate)
  const [artwork, setArtwork] = useState<ImagePicker.ImagePickerAsset | null>(null)
  const [questions, setQuestions] = useState<QuestionDraft[]>([])
  const [mapResetKey, setMapResetKey] = useState(0)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [isError, setIsError] = useState(false)
  const [successToast, setSuccessToast] = useState<{ id: number; message: string } | null>(null)
  const successToastId = useRef(0)
  const submitLock = useRef(false)
  const [showAllGenres, setShowAllGenres] = useState(false);

  const loadGenres = useCallback(async () => {
    setGenresLoading(true)
    setGenreLoadError(null)
    try {
      const { data, error } = await supabase
        .from('genres')
        .select('id, genre')
        .order('genre', { ascending: true })

      if (error) throw error
      setGenres((data ?? []) as Genre[])
    } catch (caught) {
      setGenreLoadError(
        caught instanceof Error ? caught.message : 'Could not load music genres.'
      )
    } finally {
      setGenresLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadGenres()
  }, [loadGenres])

  const setNotice = (message: string, error = false) => {
    if (error) haptics.error()
    setFeedback(message)
    setIsError(error)
  }

  const handlePickArtwork = async () => {
    setFeedback(null)
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync()
      if (!permission.granted) {
        setNotice('Allow photo library access to choose the artist image.', true)
        return
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [4, 5],
        base64: true,
        quality: 0.85,
      })
      if (result.canceled) return

      const asset = result.assets[0]
      if (!asset?.base64) {
        setNotice('Could not read the selected image. Please try again.', true)
        return
      }
      if (asset.fileSize && asset.fileSize > 5 * 1024 * 1024) {
        setNotice('Choose an image smaller than 5 MB.', true)
        return
      }

      const contentType = asset.mimeType ?? 'image/jpeg'
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(contentType)) {
        setNotice('Choose a JPEG, PNG, or WebP image.', true)
        return
      }

      setArtwork(asset)
    } catch (caught) {
      setNotice(
        caught instanceof Error ? caught.message : 'Could not open the photo library.',
        true
      )
    }
  }

  const updateQuestion = (index: number, patch: Partial<QuestionDraft>) => {
    setQuestions((current) =>
      current.map((question, questionIndex) =>
        questionIndex === index ? { ...question, ...patch } : question
      )
    )
  }

  const getQuestionsForSubmit = (): EventQuestion[] | null => {
    const result: EventQuestion[] = []
    for (const [index, draft] of questions.entries()) {
      const prompt = draft.prompt.trim()
      if (prompt.length < 5 || prompt.length > 200) {
        setNotice(`Question ${index + 1} must be 5–200 characters.`, true)
        return null
      }

      if (draft.type === 'text') {
        result.push({ id: `q${index + 1}`, prompt, type: 'text' })
        continue
      }

      const options = draft.options
        .split(',')
        .map((option) => option.trim())
        .filter(Boolean)
      const normalizedOptions = options.map((option) => option.toLowerCase())
      if (
        options.length < 2 ||
        options.length > 5 ||
        options.some((option) => option.length > 100) ||
        new Set(normalizedOptions).size !== options.length
      ) {
        setNotice(`Question ${index + 1} needs 2–5 unique options, separated by commas.`, true)
        return null
      }
      result.push({ id: `q${index + 1}`, prompt, type: 'choice', options })
    }

    return result
  }

  const handleCreate = async () => {
    setFeedback(null)
    if (!session || !profile) {
      setNotice('Sign in to create an event.', true)
      return
    }

    const cleanArtist = artist.trim()
    const cleanVenue = venue.trim()
    const cleanDetails = details.trim()
    if (cleanArtist.length < 2 || cleanArtist.length > 100) {
      setNotice('Artist name must be 2–100 characters.', true)
      return
    }
    if (cleanVenue.length < 2 || cleanVenue.length > 120) {
      setNotice('Venue name must be 2–120 characters.', true)
      return
    }
    if (cleanDetails.length < 10 || cleanDetails.length > 5000) {
      setNotice('Event details must be 10–5,000 characters.', true)
      return
    }
    if (selectedGenreId === null) {
      setNotice('Choose a music genre.', true)
      return
    }
    if (!Number.isFinite(eventDate.getTime()) || eventDate.getTime() <= Date.now()) {
      setNotice('Choose a future date and time.', true)
      return
    }
    if (!coordinate) {
      setNotice('Tap the map to pin the event location.', true)
      return
    }
    if (!artwork?.base64) {
      setNotice('Choose an artist image before publishing.', true)
      return
    }

    const organizerQuestions = getQuestionsForSubmit()
    if (!organizerQuestions) return
    if (submitLock.current) return

    const contentType = artwork.mimeType ?? 'image/jpeg'
    const extension = contentType === 'image/jpeg' ? 'jpg' : contentType.slice('image/'.length)
    const imagePath = `${profile.id}/${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 10)}.${extension}`

    submitLock.current = true
    setBusy(true)
    setFeedback(null)
    setSuccessToast(null)
    let uploadedImage = false
    let eventCreated = false
    let keepUploadedImage = false
    let createdEventId: string | null = null
    try {
      const imageData = decode(artwork.base64)
      if (imageData.byteLength > 5 * 1024 * 1024) {
        throw new Error('Choose an image smaller than 5 MB.')
      }

      const { error: uploadError } = await supabase.storage
        .from('event-artists')
        .upload(imagePath, imageData, { contentType, upsert: false })
      if (uploadError) throw uploadError
      uploadedImage = true

      const { data: eventId, error: createError } = await supabase.rpc('create_event', {
        p_artist_name: cleanArtist,
        p_venue_name: cleanVenue,
        p_details: cleanDetails,
        p_event_at: eventDate.toISOString(),
        p_latitude: coordinate.latitude,
        p_longitude: coordinate.longitude,
        p_artist_image_path: imagePath,
        p_organizer_questions: organizerQuestions,
        p_genre_id: selectedGenreId,
      })
      let verifiedEventId = eventId
      if (createError || typeof verifiedEventId !== 'string') {
        const { data: savedEvent, error: verificationError } = await supabase
          .from('events')
          .select('id')
          .eq('artist_image_path', imagePath)
          .maybeSingle()

        if (verificationError) {
          keepUploadedImage = true
          throw new Error(
            'Could not confirm whether your event was saved. The image was kept to avoid breaking a published event. Check My Events before trying again.'
          )
        }
        if (savedEvent) {
          verifiedEventId = savedEvent.id
        } else if (createError) {
          throw createError
        } else {
          throw new Error('The event was not saved because its ID was not returned.')
        }
      }

      eventCreated = true
      createdEventId = verifiedEventId
      setArtist('')
      setVenue('')
      setDetails('')
      setSelectedGenreId(null)
      setEventDate(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000))
      setCoordinate(defaultCoordinate)
      setArtwork(null)
      setQuestions([])
      setFeedback(null)
      setIsError(false)
      haptics.success()
      successToastId.current += 1
      setSuccessToast({
        id: successToastId.current,
        message: 'Your event has been published.',
      })
      setMapResetKey((current) => current + 1)
    } catch (caught) {
      if (uploadedImage && !eventCreated && !keepUploadedImage) {
        try {
          const { error: cleanupError } = await supabase.storage
            .from('event-artists')
            .remove([imagePath])
          if (cleanupError) {
            setNotice(
              `${caught instanceof Error ? caught.message : 'Could not publish the event.'} The uploaded image could not be removed.`,
              true
            )
            return
          }
        } catch (cleanupCaught) {
          setNotice(
            `${caught instanceof Error ? caught.message : 'Could not publish the event.'} The uploaded image could not be removed: ${
              cleanupCaught instanceof Error ? cleanupCaught.message : 'unknown error'
            }`,
            true
          )
          return
        }
      }
      setNotice(
        caught instanceof Error ? caught.message : 'Could not publish the event.',
        true
      )
    } finally {
      submitLock.current = false
      setBusy(false)
    }

    if (createdEventId) {
      try {
        router.push({
          pathname: '/event/[id]',
          params: { id: createdEventId, created: '1' },
        })
      } catch {
        setNotice(
          'Your event was published, but its page could not be opened. You can find it in My Events.',
          true
        )
      }
    }
  }

  if (isLoading) {
    return (
      <View style={styles.centerState}>
        <ActivityIndicator color={AfterhoursTheme.lime} />
      </View>
    )
  }

  if (!session || !profile) {
    return (
      <View style={styles.centerState}>
        <View style={styles.lockIcon}>
          <Feather name="lock" size={23} color={AfterhoursTheme.textDark} />
        </View>
        <Text style={styles.title}>SIGN IN TO CREATE</Text>
        <Text style={styles.subtitle}>You can explore events without an account.</Text>
        <Pressable onPress={() => router.push('/(tabs)/profile')} style={styles.primaryButton}>
          <Text style={styles.primaryButtonText}>GO TO PROFILE</Text>
        </Pressable>
      </View>
    )
  }

  return (
    <KeyboardAwareScrollView
      contentContainerStyle={styles.scrollContent}
      showsVerticalScrollIndicator={false}>
      <View style={styles.content} pointerEvents={busy ? 'none' : 'auto'}>
        <Text style={styles.eyebrow}>MAKE IT HAPPEN</Text>
        <Text style={styles.title}>CREATE AN EVENT</Text>
        <Text style={styles.subtitle}>
          Add the artist, choose the venue, and rally people around the night.
        </Text>
        {successToast ? (
          <EventSuccessToast key={successToast.id} message={successToast.message} />
        ) : null}

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>EVENT DETAILS</Text>
          <FormField
            label="ARTIST"
            placeholder="Artist or DJ name"
            value={artist}
            onChangeText={setArtist}
            maxLength={100}
          />
          <FormField
            label="VENUE"
            placeholder="One Club, KAYO..."
            value={venue}
            onChangeText={setVenue}
            maxLength={120}
          />
          <View style={styles.spacedField}>
            <Text style={styles.label}>MUSIC GENRE</Text>
            {genresLoading ? (
              <View style={styles.genreState}>
                <ActivityIndicator color={AfterhoursTheme.lime} />
              </View>
            ) : genreLoadError ? (
              <View style={styles.genreState}>
                <Text style={styles.genreError}>{genreLoadError}</Text>
                <Pressable onPress={() => void loadGenres()}>
                  <Text style={styles.genreRetry}>TRY AGAIN</Text>
                </Pressable>
              </View>
            ) : genres.length === 0 ? (
              <View style={styles.genreState}>
                <Text style={styles.genreError}>No music genres are available.</Text>
              </View>
            ) : (
              <View style={styles.genreGrid}>
                {showAllGenres ? genres.map((genre) => {
                  const selected = selectedGenreId === genre.id
                  return (
                    <Pressable
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      key={genre.id}
                      onPress={() => {setSelectedGenreId(genre.id); haptics.light()}}
                      style={[styles.genreChip, selected && styles.genreChipSelected]}>
                      <Text
                        style={[styles.genreChipText, selected && styles.genreChipTextSelected]}>
                        {genre.genre.toUpperCase()}
                      </Text>
                    </Pressable>
                  )
                }) : genres.slice(0, 7).map((genre) => {
                  const selected = selectedGenreId === genre.id
                  return (
                    <Pressable
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      key={genre.id}
                      onPress={() => {setSelectedGenreId(genre.id); haptics.light()}}
                      style={[styles.genreChip, selected && styles.genreChipSelected]}>
                      <Text
                        style={[styles.genreChipText, selected && styles.genreChipTextSelected]}>
                        {genre.genre.toUpperCase()}
                      </Text>
                    </Pressable>
                  )
                })}

                <Text style={{color: AfterhoursTheme.textSecondary, textDecorationLine: "underline", paddingTop: 10}} onPress={() => setShowAllGenres(!showAllGenres)}>{!showAllGenres ? "show more" : "show less"}</Text>
              </View>
            )}
          </View>
          <View style={styles.spacedField}>
            <EventDateTimeField value={eventDate} onChange={setEventDate} />
          </View>
          <Text style={styles.label}>EVENT DETAILS</Text>
          <TextInput
            value={details}
            onChangeText={setDetails}
            placeholder="What should people know about this event?"
            placeholderTextColor={AfterhoursTheme.textMuted}
            multiline
            maxLength={5000}
            textAlignVertical="top"
            style={[styles.input, styles.multilineInput]}
          />
          <Text style={styles.characterCount}>{details.length}/5000</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>ARTIST IMAGE</Text>
          <Text style={styles.helpText}>This image will be publicly visible on the event.</Text>
          <Pressable onPress={handlePickArtwork} style={styles.artworkButton}>
            {artwork?.uri ? (
              <Image source={{ uri: artwork.uri }} style={styles.artworkPreview} />
            ) : (
              <>
                <Feather name="image" size={23} color={AfterhoursTheme.lime} />
                <Text style={styles.artworkText}>CHOOSE ARTIST IMAGE</Text>
                <Text style={styles.helpText}>JPEG, PNG, or WebP · Up to 5 MB</Text>
              </>
            )}
          </Pressable>
        </View>

        {/* <View style={styles.card}>
          <Text style={styles.sectionTitle}>PIN THE LOCATION</Text>
          <Text style={styles.helpText}>
            Move the map to the venue and tap to place or move the pin.
          </Text>
          <View style={styles.mapWrap}>
            <EventMapPicker key={mapResetKey} onSelect={setCoordinate} />
          </View>
          <Text style={styles.coordinates}>
            {coordinate
              ? `PIN: ${coordinate.latitude.toFixed(5)}, ${coordinate.longitude.toFixed(5)}`
              : 'No location pin selected'}
          </Text>
        </View> */}

        <View style={styles.card}>
          <View style={styles.questionHeader}>
            <View style={styles.questionHeading}>
              <Text style={styles.sectionTitle}>ORGANIZER QUESTIONS</Text>
              <Text style={styles.helpText}>Optional · Up to 3 required attendee answers</Text>
            </View>
            {questions.length < 3 && (
              <Pressable
                onPress={() => setQuestions((current) => [...current, { ...emptyQuestion }])}
                style={styles.addButton}>
                <Feather name="plus" size={15} color={AfterhoursTheme.lime} />
                <Text style={styles.addButtonText}>ADD</Text>
              </Pressable>
            )}
          </View>

          {questions.map((question, index) => (
            <View key={index} style={styles.questionBlock}>
              <View style={styles.questionTopRow}>
                <Text style={styles.label}>QUESTION {index + 1}</Text>
                <Pressable
                  accessibilityLabel={`Remove question ${index + 1}`}
                  onPress={() =>
                    setQuestions((current) =>
                      current.filter((_, questionIndex) => questionIndex !== index)
                    )
                  }>
                  <Feather name="x" size={17} color={AfterhoursTheme.textSecondary} />
                </Pressable>
              </View>
              <TextInput
                value={question.prompt}
                onChangeText={(prompt) => updateQuestion(index, { prompt })}
                placeholder="What should attendees let you know?"
                placeholderTextColor={AfterhoursTheme.textMuted}
                maxLength={200}
                style={styles.input}
              />
              <View style={styles.choiceRow}>
                {(['text', 'choice'] as const).map((type) => (
                  <Pressable
                    key={type}
                    onPress={() => updateQuestion(index, { type })}
                    style={[styles.choiceButton, question.type === type && styles.choiceActive]}>
                    <Text
                      style={[
                        styles.choiceText,
                        question.type === type && styles.choiceTextActive,
                      ]}>
                      {type === 'text' ? 'SHORT ANSWER' : 'SINGLE CHOICE'}
                    </Text>
                  </Pressable>
                ))}
              </View>
              {question.type === 'choice' && (
                <TextInput
                  value={question.options}
                  onChangeText={(options) => updateQuestion(index, { options })}
                  placeholder="Options separated by commas"
                  placeholderTextColor={AfterhoursTheme.textMuted}
                  maxLength={500}
                  style={styles.input}
                />
              )}
            </View>
          ))}
        </View>

        <View style={styles.feedbackSpace}>
          {feedback && (
            <Text style={[styles.feedback, isError ? styles.error : styles.success]}>{feedback}</Text>
          )}
        </View>

        <Text style={styles.costNotice}>
          CREATING AN EVENT COSTS {EVENT_CREATION_COST} POINTS
        </Text>
        <Pressable
          disabled={busy}
          onPress={handleCreate}
          style={[styles.primaryButton, busy && styles.disabledButton]}>
          {busy ? (
            <ActivityIndicator color={AfterhoursTheme.textDark} />
          ) : (
            <Text style={styles.primaryButtonText}>PUBLISH EVENT</Text>
          )}
        </Pressable>
      </View>
    </KeyboardAwareScrollView>
  )
}

function FormField({
  label,
  ...props
}: React.ComponentProps<typeof TextInput> & { label: string }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        {...props}
        placeholderTextColor={AfterhoursTheme.textMuted}
        style={styles.input}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  scrollContent: { flexGrow: 1, paddingBottom: 32 },
  content: { width: '100%', maxWidth: 460, alignSelf: 'center', paddingHorizontal: 20 },
  eyebrow: {
    color: AfterhoursTheme.lime,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.8,
    marginTop: 16,
  },
  title: {
    color: AfterhoursTheme.textPrimary,
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: -0.5,
    marginTop: 5,
  },
  subtitle: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 5,
    marginBottom: 15,
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    gap: 12,
  },
  lockIcon: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: AfterhoursTheme.lime,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  card: {
    backgroundColor: AfterhoursTheme.surface,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    borderRadius: 17,
    padding: 16,
    marginBottom: 13,
  },
  sectionTitle: {
    color: AfterhoursTheme.lime,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
    marginBottom: 13,
  },
  field: { marginBottom: 14 },
  spacedField: { marginBottom: 14 },
  genreGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  genreChip: {
    minHeight: 38,
    justifyContent: 'center',
    backgroundColor: 'rgba(20, 20, 20, 0.94)',
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    borderRadius: 19,
    paddingHorizontal: 13,
  },
  genreChipSelected: {
    backgroundColor: AfterhoursTheme.lime,
    borderColor: AfterhoursTheme.lime,
  },
  genreChipText: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  genreChipTextSelected: { color: AfterhoursTheme.textDark },
  genreState: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(20, 20, 20, 0.94)',
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    borderRadius: 11,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  genreError: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 12,
    textAlign: 'center',
  },
  genreRetry: {
    color: AfterhoursTheme.lime,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  label: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginBottom: 7,
  },
  input: {
    minHeight: 48,
    color: AfterhoursTheme.textPrimary,
    backgroundColor: 'rgba(20, 20, 20, 0.94)',
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    borderRadius: 11,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 14,
  },
  multilineInput: { minHeight: 112, paddingTop: 12 },
  characterCount: {
    color: AfterhoursTheme.textMuted,
    fontSize: 10,
    textAlign: 'right',
    marginTop: 5,
  },
  helpText: { color: AfterhoursTheme.textSecondary, fontSize: 12, lineHeight: 17 },
  artworkButton: {
    minHeight: 150,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(20, 20, 20, 0.94)',
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    borderRadius: 12,
    marginTop: 12,
    overflow: 'hidden',
  },
  artworkPreview: { width: '100%', height: 210, resizeMode: 'cover' },
  artworkText: {
    color: AfterhoursTheme.lime,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  mapWrap: { marginTop: 12 },
  coordinates: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 11,
    marginTop: 8,
    fontVariant: ['tabular-nums'],
  },
  questionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  questionHeading: { flex: 1 },
  addButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    borderRadius: 99,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  addButtonText: { color: AfterhoursTheme.lime, fontSize: 10, fontWeight: '900' },
  questionBlock: {
    paddingTop: 13,
    marginTop: 4,
    borderTopWidth: 1,
    borderTopColor: AfterhoursTheme.border,
    gap: 9,
  },
  questionTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  choiceRow: { flexDirection: 'row', gap: 8 },
  choiceButton: {
    flex: 1,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: AfterhoursTheme.border,
    borderRadius: 10,
    paddingVertical: 9,
  },
  choiceActive: { borderColor: AfterhoursTheme.lime, backgroundColor: 'rgba(212, 255, 0, 0.08)' },
  choiceText: { color: AfterhoursTheme.textSecondary, fontSize: 9, fontWeight: '800' },
  choiceTextActive: { color: AfterhoursTheme.lime },
  feedbackSpace: { minHeight: 10 },
  feedback: { fontSize: 12, lineHeight: 18, marginBottom: 10 },
  error: { color: '#FF8888' },
  success: { color: AfterhoursTheme.lime },
  costNotice: {
    color: AfterhoursTheme.textSecondary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
    textAlign: 'center',
    marginBottom: 10,
  },
  primaryButton: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: AfterhoursTheme.lime,
    borderRadius: 12,
    paddingHorizontal: 18,
    paddingVertical: 13,
  },
  primaryButtonText: {
    color: AfterhoursTheme.textDark,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  disabledButton: { opacity: 0.6 },
})
