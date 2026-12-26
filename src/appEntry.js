const inviteParams = ['friendInvite', 'groupInvite']
const authParams = ['code', 'token_hash', 'error', 'error_code', 'error_description']
const authHashParams = ['access_token', 'refresh_token', 'type', 'error', 'error_code', 'error_description']

function accountPath(pathname) {
  const path = pathname.replace(/\/+$/, '')
  return path === '/login' || path === '/signup' ? path : ''
}

export function initialAuthMode(href) {
  const url = new URL(href)
  const path = accountPath(url.pathname)
  if (path) return path.slice(1)
  if (inviteParams.some(key => url.searchParams.has(key))) return 'signup'

  const hash = new URLSearchParams(url.hash.slice(1))
  if (authParams.some(key => url.searchParams.has(key)) || authHashParams.some(key => hash.has(key))) {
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
