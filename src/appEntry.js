const inviteParams = ['friendInvite', 'groupInvite']
const authParams = ['code', 'token_hash', 'error', 'error_code', 'error_description']
const authHashParams = ['access_token', 'refresh_token', 'type', 'error', 'error_code', 'error_description']

function accountPath(pathname) {
  const path = pathname.replace(/\/+$/, '')
  return path === '/login' || path === '/signup' ? path : ''
}

export function initialAuthMode(href) {
  const url = new URL(href)
  const callback = new URLSearchParams(url.hash.slice(1))
  if ([callback, url.searchParams].some(params => params.get('error_code') === 'otp_expired')) return 'link-error'
  if (callback.get('type') === 'recovery') return 'recovery'
  const path = accountPath(url.pathname)
  if (path) return path.slice(1)
  if (inviteParams.some(key => url.searchParams.has(key))) return 'signup'

  if (authParams.some(key => url.searchParams.has(key)) || authHashParams.some(key => callback.has(key))) {
    return 'login'
  }
  return null
}

export function authReturnUrl(href) {
  const url = new URL(href)
  if (accountPath(url.pathname)) url.pathname = '/'
  url.hash = ''
  for (const key of [...url.searchParams.keys()]) {
    if (!inviteParams.includes(key)) url.searchParams.delete(key)
  }
  return url.href
}

export function signedInHomeUrl(href) {
  const url = new URL(href)
  if (!accountPath(url.pathname)) return null
  url.pathname = '/'
  return url.href
}


// Capture invite and callback intent before Supabase can clean up the URL.
export const browserAuthMode = typeof window === 'undefined' ? null : initialAuthMode(window.location.href)

// Supabase may finish processing the link before React subscribes.
// Only accept the session returned by this tab's recovery link.
export function recoveryMatcher(href) {
  let token = new URLSearchParams(new URL(href).hash.slice(1)).get('access_token')
  return session => {
    const matches = Boolean(token && session?.access_token === token)
    token = null
    return matches
  }
}

export const matchesRecovery = browserAuthMode === 'recovery' && recoveryMatcher(window.location.href)
