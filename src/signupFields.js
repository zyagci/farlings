import { useEffect, useState } from 'react'
import { supabase } from './supabaseClient'

export function useUsernameCheck(username, enabled = true) {
  const [result, setResult] = useState(null)
  const valid = /^[a-z0-9_]{3,20}$/.test(username)
  const status = result?.username === username ? result.status : null

  useEffect(() => {
    if (!enabled || !valid) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      const { data, error } = await supabase.rpc('is_username_available', {
        candidate_username: username,
      }).abortSignal(controller.signal)
      if (!controller.signal.aborted) {
        setResult({ username, status: error ? 'error' : data ? 'available' : 'taken' })
      }
    }, 400)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [enabled, username, valid])

  const hint = !valid
    ? 'Use 3–20 lowercase letters, numbers, or underscores.'
    : {
        available: 'Username available.',
        taken: 'This username is taken.',
        error: 'Could not check availability. Try editing the username.',
      }[status] ?? 'Checking availability…'
  const hintClass = status === 'available' ? 'auth-message'
    : ['taken', 'error'].includes(status) ? 'auth-error' : 'auth-field-hint'

  return { status, hint, hintClass, markTaken: () => setResult({ username, status: 'taken' }) }
}

export function authRedirectUrl() {
  const redirect = new URL(window.location.href)
  redirect.hash = ''
  for (const key of [...redirect.searchParams.keys()]) {
    if (key !== 'friendInvite' && key !== 'groupInvite') redirect.searchParams.delete(key)
  }
  return redirect.href
}
