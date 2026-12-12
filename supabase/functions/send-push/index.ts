import { createClient } from 'npm:@supabase/supabase-js@2.120.0'

type NotificationRow = {
  id: string
  recipient_id: string
  type:
    | 'event_created'
    | 'event_points'
    | 'new_follower'
    | 'following_created_event'
    | 'following_going'
    | 'drop_approved'
    | 'drop_rejected'
    | 'event_happening'
    | 'event_expired'
  event_id: string | null
  actor_id: string | null
  points: number | null
}

type PushTokenRow = {
  token: string
  latitude: number | null
  longitude: number | null
  radius_km: number
}

type EventRow = {
  artist_name: string
  venue_name: string
  latitude: number
  longitude: number
}

type ExpoPushMessage = {
  to: string
  title: string
  body: string
  sound: 'default'
  data: {
    event_id?: string
    profile_id?: string
    notification_type: NotificationRow['type']
  }
}

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send'
const EARTH_RADIUS_KM = 6371.0088

function distanceInKilometers(
  first: { latitude: number; longitude: number },
  second: { latitude: number; longitude: number }
) {
  const radians = (degrees: number) => (degrees * Math.PI) / 180
  const latitudeDifference = radians(second.latitude - first.latitude)
  const longitudeDifference = radians(second.longitude - first.longitude)
  const haversine =
    Math.sin(latitudeDifference / 2) ** 2 +
    Math.cos(radians(first.latitude)) *
      Math.cos(radians(second.latitude)) *
      Math.sin(longitudeDifference / 2) ** 2

  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(Math.min(1, haversine)))
}

function chunk<T>(items: T[], size: number) {
  const chunks: T[][] = []
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size))
  }
  return chunks
}

async function sendMessages(messages: ExpoPushMessage[]) {
  const invalidTokens: string[] = []

  for (const batch of chunk(messages, 100)) {
    const response = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-Encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(batch),
    })

    if (!response.ok) {
      const responseBody = await response.text()
      throw new Error(`Expo Push API returned ${response.status}: ${responseBody}`)
    }

    const result = (await response.json()) as {
      data?: Array<{ status?: string; details?: { error?: string } }>
      errors?: unknown[]
    }
    result.data?.forEach((ticket, index) => {
      if (ticket.details?.error === 'DeviceNotRegistered') {
        invalidTokens.push(batch[index].to)
      }
    })
    if (result.errors?.length) {
      console.error('Expo Push API errors:', result.errors)
    }
  }

  return invalidTokens
}

Deno.serve(async (request) => {
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const secretKeysRaw = Deno.env.get('SUPABASE_SECRET_KEYS')
  if (!supabaseUrl || !secretKeysRaw) {
    return Response.json({ error: 'Push service is not configured.' }, { status: 500 })
  }

  let secretKeys: Record<string, string>
  try {
    secretKeys = JSON.parse(secretKeysRaw)
  } catch {
    return Response.json({ error: 'Push service is not configured.' }, { status: 500 })
  }

  const secretKey = secretKeys.default
  if (!secretKey || request.headers.get('apikey') !== secretKey) {
    return Response.json({ error: 'Unauthorized.' }, { status: 401 })
  }

  const supabaseAdmin = createClient(supabaseUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

    if (request.method !== 'POST') {
      return Response.json({ error: 'Method not allowed.' }, { status: 405 })
    }

    let payload: { record?: NotificationRow }
    try {
      payload = await request.json()
    } catch {
      return Response.json({ error: 'Invalid request.' }, { status: 400 })
    }

    const notification = payload.record
    if (!notification || !notification.recipient_id) {
      return Response.json({ error: 'Invalid notification payload.' }, { status: 400 })
    }

    if (notification.type === 'new_follower') {
      return await sendFollowerPush(supabaseAdmin, notification)
    }

    if (
      notification.type === 'following_created_event' ||
      notification.type === 'following_going'
    ) {
      return await sendFollowingActivityPush(supabaseAdmin, notification)
    }

    if (notification.type === 'drop_approved' || notification.type === 'drop_rejected') {
      return await sendDropDecisionPush(supabaseAdmin, notification)
    }

    if (notification.type === 'event_happening' || notification.type === 'event_expired') {
      return await sendEventOutcomePush(supabaseAdmin, notification)
    }

    if (
      !notification.event_id ||
      (notification.type !== 'event_created' && notification.type !== 'event_points')
    ) {
      return Response.json({ error: 'Invalid notification payload.' }, { status: 400 })
    }
    const eventId = notification.event_id

    const { data: event, error: eventError } = await supabaseAdmin
      .from('events')
      .select('artist_name, venue_name, latitude, longitude')
      .eq('id', eventId)
      .maybeSingle()

    if (eventError) {
      console.error('Could not load event for push notification:', eventError)
      return Response.json({ error: 'Could not load event.' }, { status: 500 })
    }
    if (!event) {
      return Response.json({ ignored: true })
    }

    const { data: tokenRows, error: tokenError } = await supabaseAdmin
      .from('push_tokens')
      .select('token, latitude, longitude, radius_km')
      .eq('user_id', notification.recipient_id)

    if (tokenError) {
      console.error('Could not load push tokens:', tokenError)
      return Response.json({ error: 'Could not load push tokens.' }, { status: 500 })
    }

    const eventRow = event as EventRow
    const eligibleTokens = ((tokenRows ?? []) as PushTokenRow[]).filter((tokenRow) => {
      if (notification.type === 'event_points') return true
      if (tokenRow.latitude === null || tokenRow.longitude === null) return false

      const distance = distanceInKilometers(
        { latitude: tokenRow.latitude, longitude: tokenRow.longitude },
        { latitude: eventRow.latitude, longitude: eventRow.longitude }
      )
      return distance <= tokenRow.radius_km
    })

    const title =
      notification.type === 'event_created'
        ? 'New event near you'
        : 'Your event got points'
    const body =
      notification.type === 'event_created'
        ? `${eventRow.artist_name} at ${eventRow.venue_name}`
        : `${notification.points ?? 0} points added to ${eventRow.artist_name}`

    const messages = eligibleTokens
      .filter((tokenRow) => /^Expo(nent)?PushToken\[/.test(tokenRow.token))
      .map((tokenRow): ExpoPushMessage => ({
        to: tokenRow.token,
        title,
        body,
        sound: 'default',
        data: {
          event_id: eventId,
          notification_type: notification.type,
        },
      }))

    return await deliver(supabaseAdmin, messages)
})

type AdminClient = ReturnType<typeof createClient>

async function deliver(supabaseAdmin: AdminClient, messages: ExpoPushMessage[]) {
  if (messages.length === 0) {
    return Response.json({ sent: 0 })
  }

  try {
    const invalidTokens = await sendMessages(messages)
    if (invalidTokens.length > 0) {
      const { error: deleteError } = await supabaseAdmin
        .from('push_tokens')
        .delete()
        .in('token', invalidTokens)

      if (deleteError) {
        console.error('Could not remove unregistered push tokens:', deleteError)
      }
    }
  } catch (caught) {
    console.error('Could not send Expo push notifications:', caught)
    return Response.json({ error: 'Could not send push notifications.' }, { status: 502 })
  }

  return Response.json({ sent: messages.length })
}

async function sendFollowerPush(supabaseAdmin: AdminClient, notification: NotificationRow) {
  if (!notification.actor_id) return Response.json({ ignored: true })

  const [actorResult, tokenResult] = await Promise.all([
    supabaseAdmin
      .from('profiles')
      .select('username, account_type, organization_name')
      .eq('id', notification.actor_id)
      .maybeSingle(),
    supabaseAdmin.from('push_tokens').select('token').eq('user_id', notification.recipient_id),
  ])

  if (actorResult.error || tokenResult.error) {
    console.error('Could not prepare follower push:', actorResult.error ?? tokenResult.error)
    return Response.json({ error: 'Could not prepare push notification.' }, { status: 500 })
  }
  if (!actorResult.data) return Response.json({ ignored: true })

  const actor = actorResult.data as {
    username: string
    account_type: string | null
    organization_name: string | null
  }
  const name =
    actor.account_type === 'business' && actor.organization_name?.trim()
      ? actor.organization_name.trim()
      : `@${actor.username}`

  const messages = ((tokenResult.data ?? []) as { token: string }[])
    .filter((row) => /^Expo(nent)?PushToken\[/.test(row.token))
    .map((row): ExpoPushMessage => ({
      to: row.token,
      title: 'New follower',
      body: `${name} started following you`,
      sound: 'default',
      data: { profile_id: notification.actor_id ?? undefined, notification_type: 'new_follower' },
    }))

  return await deliver(supabaseAdmin, messages)
}

function socialName(actor: {
  username: string
  account_type: string | null
  organization_name: string | null
}) {
  return actor.account_type === 'business' && actor.organization_name?.trim()
    ? actor.organization_name.trim()
    : `@${actor.username}`
}

async function sendFollowingActivityPush(
  supabaseAdmin: AdminClient,
  notification: NotificationRow
) {
  if (!notification.actor_id || !notification.event_id) return Response.json({ ignored: true })

  const [actorResult, eventResult, tokenResult] = await Promise.all([
    supabaseAdmin
      .from('profiles')
      .select('username, account_type, organization_name')
      .eq('id', notification.actor_id)
      .maybeSingle(),
    supabaseAdmin
      .from('events')
      .select('artist_name, venue_name')
      .eq('id', notification.event_id)
      .maybeSingle(),
    supabaseAdmin.from('push_tokens').select('token').eq('user_id', notification.recipient_id),
  ])

  const failure = actorResult.error ?? eventResult.error ?? tokenResult.error
  if (failure) {
    console.error('Could not prepare following activity push:', failure)
    return Response.json({ error: 'Could not prepare push notification.' }, { status: 500 })
  }
  if (!actorResult.data || !eventResult.data) return Response.json({ ignored: true })

  const name = socialName(
    actorResult.data as { username: string; account_type: string | null; organization_name: string | null }
  )
  const event = eventResult.data as { artist_name: string; venue_name: string }
  const title =
    notification.type === 'following_created_event'
      ? `${name} created an event`
      : `${name} is going out`
  const body = `${event.artist_name} at ${event.venue_name}`

  const messages = ((tokenResult.data ?? []) as { token: string }[])
    .filter((row) => /^Expo(nent)?PushToken\[/.test(row.token))
    .map((row): ExpoPushMessage => ({
      to: row.token,
      title,
      body,
      sound: 'default',
      data: { event_id: notification.event_id ?? undefined, notification_type: notification.type },
    }))

  return await deliver(supabaseAdmin, messages)
}

async function sendDropDecisionPush(supabaseAdmin: AdminClient, notification: NotificationRow) {
  if (!notification.event_id) return Response.json({ ignored: true })

  const [eventResult, tokenResult] = await Promise.all([
    supabaseAdmin.from('events').select('artist_name').eq('id', notification.event_id).maybeSingle(),
    supabaseAdmin.from('push_tokens').select('token').eq('user_id', notification.recipient_id),
  ])
  const failure = eventResult.error ?? tokenResult.error
  if (failure) {
    console.error('Could not prepare drop decision push:', failure)
    return Response.json({ error: 'Could not prepare push notification.' }, { status: 500 })
  }

  const eventName = (eventResult.data as { artist_name: string } | null)?.artist_name ?? 'your event'
  const approved = notification.type === 'drop_approved'
  const messages = ((tokenResult.data ?? []) as { token: string }[])
    .filter((row) => /^Expo(nent)?PushToken\[/.test(row.token))
    .map((row): ExpoPushMessage => ({
      to: row.token,
      title: approved ? 'Drop request approved' : 'Drop request declined',
      body: approved
        ? `You're no longer hosting ${eventName}.`
        : `You're still hosting ${eventName}.`,
      sound: 'default',
      data: { event_id: notification.event_id ?? undefined, notification_type: notification.type },
    }))

  return await deliver(supabaseAdmin, messages)
}

/** "It's happening" (a venue claimed it) and "expired, 25% back" for the people who backed it. */
async function sendEventOutcomePush(supabaseAdmin: AdminClient, notification: NotificationRow) {
  if (!notification.event_id) return Response.json({ ignored: true })

  const [eventResult, hostResult, tokenResult] = await Promise.all([
    supabaseAdmin
      .from('events')
      .select('artist_name, venue_name')
      .eq('id', notification.event_id)
      .maybeSingle(),
    notification.type === 'event_happening' && notification.actor_id
      ? supabaseAdmin
          .from('profiles')
          .select('username, account_type, organization_name')
          .eq('id', notification.actor_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabaseAdmin.from('push_tokens').select('token').eq('user_id', notification.recipient_id),
  ])

  const failure = eventResult.error ?? hostResult.error ?? tokenResult.error
  if (failure) {
    console.error('Could not prepare event outcome push:', failure)
    return Response.json({ error: 'Could not prepare push notification.' }, { status: 500 })
  }
  if (!eventResult.data) return Response.json({ ignored: true })

  const event = eventResult.data as { artist_name: string; venue_name: string }
  const host = hostResult.data as
    | { username: string; account_type: string | null; organization_name: string | null }
    | null

  const title =
    notification.type === 'event_happening'
      ? `It's happening: ${event.artist_name}`
      : `${event.artist_name} didn't get a venue`
  const body =
    notification.type === 'event_happening'
      ? host
        ? `${socialName(host)} is hosting it. Watch for the date and tickets.`
        : 'A venue is hosting it. Watch for the date and tickets.'
      : `${notification.points ?? 0} points (25% of what you invested) are back in your balance.`

  const messages = ((tokenResult.data ?? []) as { token: string }[])
    .filter((row) => /^Expo(nent)?PushToken\[/.test(row.token))
    .map((row): ExpoPushMessage => ({
      to: row.token,
      title,
      body,
      sound: 'default',
      data: { event_id: notification.event_id ?? undefined, notification_type: notification.type },
    }))

  return await deliver(supabaseAdmin, messages)
}
