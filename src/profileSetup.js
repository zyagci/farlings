export function resendSignupEmail(client, email, emailRedirectTo) {
  return client.auth.resend({
    type: 'signup',
    email: email.trim(),
    options: { emailRedirectTo },
  })
}

export function saveSetupProfile(client, userId, profile, fields) {
  const profiles = client.from('profiles')
  if (!profile) {
    return profiles.insert({ id: userId, ...fields }).select('username, display_name').maybeSingle()
  }

  // Keep the concurrent-edit guard even for accounts created without a username.
  const update = profiles.update(fields).eq('id', userId)
  const guarded = profile.username === null
    ? update.is('username', null)
    : update.eq('username', profile.username)
  return guarded.select('username, display_name').maybeSingle()
}

export function setupError(stage, failure) {
  const code = failure.code
  if (failure.status === 429 || code === 'over_request_rate_limit') {
    return 'Too many attempts. Wait a moment, then try again.'
  }
  if (failure.status === 401 || code === 'session_not_found' || code === 'PGRST301') {
    return 'Your session expired. Reload the page and log in again.'
  }
  if (stage === 'finish') return 'Your profile was saved, but account setup is incomplete. Press Continue to retry.'
  if (stage === 'account') return 'Could not update your account settings. Press Continue to retry.'
  if (code === '42501') return 'The database denied permission to save your profile (42501).'
  if (code === '23502') return 'The database requires a missing profile field (23502).'
  if (code === '23514' || code === '22001') return 'Check your name and username. One of them does not meet the profile requirements.'
  return 'Could not save your profile. Check your connection and try again.'
}
