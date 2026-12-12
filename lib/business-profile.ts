import type { User } from '@supabase/supabase-js'

import { supabase } from '@/lib/supabase'

/**
 * Activates the business profile for a business sign-up. New business accounts must be approved
 * by an admin first: until then the server keeps the request pending and this returns 'pending'.
 */
export async function synchronizeBusinessProfile(
  user: User
): Promise<'active' | 'pending' | 'skipped'> {
  if (user.user_metadata.account_type !== 'business') return 'skipped'

  const organization = user.user_metadata.organization_name
  const activityCities = user.user_metadata.activity_cities
  const organizationName = typeof organization === 'string' ? organization.trim() : ''
  const cities = Array.isArray(activityCities)
    ? activityCities.filter(
        (city): city is string => typeof city === 'string' && city.trim().length > 0
      )
    : []

  if (organizationName.length < 2 || cities.length === 0) {
    throw new Error('Business account details are incomplete.')
  }

  const { data: updatedProfile, error: updateError } = await supabase
    .from('profiles')
    .update({ account_type: 'business' })
    .eq('id', user.id)
    .select('id')
    .maybeSingle()

  if (updateError || !updatedProfile) {
    const { data: currentProfile, error: readError } = await supabase
      .from('profiles')
      .select('account_type')
      .eq('id', user.id)
      .maybeSingle()
    if (readError) throw readError
    if (currentProfile?.account_type !== 'business') {
      throw updateError ?? new Error('The business profile could not be updated.')
    }
  }

  const { data: statusRow, error: statusError } = await supabase
    .from('profiles')
    .select('account_type, business_status')
    .eq('id', user.id)
    .maybeSingle()
  // Older databases without the approval columns: keep the previous behaviour.
  if (!statusError && statusRow) {
    const row = statusRow as { account_type: string | null; business_status: string | null }
    if (row.account_type !== 'business' || row.business_status !== 'approved') {
      if (row.business_status === 'pending' || row.business_status === 'rejected') return 'pending'
    }
  }

  const { error: businessProfileError } = await supabase.rpc('update_my_business_profile', {
    p_organization_name: organizationName,
    p_activity_cities: cities,
  })
  if (businessProfileError) throw businessProfileError
  return 'active'
}
