import { createClient } from 'npm:@supabase/supabase-js@2.120.0'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function jsonResponse(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed.' }, 405)

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const publishableKeysRaw = Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')
  const secretKeysRaw = Deno.env.get('SUPABASE_SECRET_KEYS')
  if (!supabaseUrl || !publishableKeysRaw || !secretKeysRaw) {
    return jsonResponse({ error: 'Authentication service is not configured.' }, 500)
  }

  let credentials: { identifier?: unknown; password?: unknown }
  try {
    credentials = await request.json()
  } catch {
    return jsonResponse({ error: 'Invalid request.' }, 400)
  }

  const identifier =
    typeof credentials.identifier === 'string' ? credentials.identifier.trim() : ''
  const password = typeof credentials.password === 'string' ? credentials.password : ''
  if (!identifier || !password || identifier.length > 254 || password.length > 128) {
    return jsonResponse({ error: 'Invalid email/username or password.' }, 400)
  }

  let publishableKeys: Record<string, string>
  let secretKeys: Record<string, string>
  try {
    publishableKeys = JSON.parse(publishableKeysRaw)
    secretKeys = JSON.parse(secretKeysRaw)
  } catch {
    return jsonResponse({ error: 'Authentication service is not configured.' }, 500)
  }

  const publishableKey = publishableKeys.default
  const secretKey = secretKeys.default
  if (!publishableKey || !secretKey) {
    return jsonResponse({ error: 'Authentication service is not configured.' }, 500)
  }

  const adminClient = createClient(supabaseUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const authClient = createClient(supabaseUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  let email = identifier
  if (!identifier.includes('@')) {
    const { data: profile, error: lookupError } = await adminClient
      .from('profiles')
      .select('email')
      .eq('username', identifier.toLowerCase())
      .maybeSingle()

    if (lookupError) return jsonResponse({ error: 'Unable to sign in right now.' }, 500)
    email = profile?.email ?? 'unknown-user@invalid.example'
  }

  const { data, error } = await authClient.auth.signInWithPassword({ email, password })
  if (error || !data.session) {
    return jsonResponse({ error: 'Invalid email/username or password.' }, 400)
  }

  return jsonResponse({ session: data.session }, 200)
})
