import { useEffect, useState } from 'react'
import { supabase } from './supabaseClient'
import { deviceTimezone, readAccountTimezone } from './accountTimezone'
import { saveSetupProfile, setupError } from './profileSetup'
import { useUsernameCheck } from './signupFields'

export default function GoogleProfileSetup({ user, emailProfilePending = false, children }) {
  const [profile, setProfile] = useState(undefined)
  const [name, setName] = useState(user.user_metadata?.full_name || user.user_metadata?.name || '')
  const [username, setUsername] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const needsSetup = profile !== undefined && (emailProfilePending || !profile?.username || profile.username === user.id)
  const keepingUsername = emailProfilePending && username === profile?.username && /^[a-z0-9_]{3,20}$/.test(username)
  const check = useUsernameCheck(username, needsSetup && !keepingUsername)
  const canSave = Boolean(name.trim()) && (keepingUsername || check.status === 'available')

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      const { data, error } = await supabase.from('profiles').select('username, display_name')
        .eq('id', user.id).maybeSingle().abortSignal(controller.signal)
      if (controller.signal.aborted) return
      if (error) setError('Could not load your profile.')
      else {
        setProfile(data)
        if (emailProfilePending && data && data.username !== user.id) {
          setName(current => current || data.display_name || '')
          setUsername(current => current || data.username || '')
        }
      }
    }
    load()
    return () => controller.abort()
  }, [user.id, attempt, emailProfilePending])

  async function save(event) {
    event.preventDefault()
    if (busy || !needsSetup || !canSave) return
    setBusy(true)
    setError('')
    let stage = 'account'
    try {
      const accountData = {
        location_setup_pending: true,
        timezone: readAccountTimezone(user) || deviceTimezone(),
      }
      if (!emailProfilePending) {
        const { error: accountError } = await supabase.auth.updateUser({ data: accountData })
        if (accountError) throw accountError
      }
      const fields = { display_name: name.trim(), username }
      stage = 'profile'
      const unchanged = keepingUsername && profile.display_name === fields.display_name
      const { data, error } = unchanged
        ? { data: profile }
        : await saveSetupProfile(supabase, user.id, profile, fields)
      if (error) throw error
      if (!data) {
        setError('No profile was updated. Reload the page to check your latest profile and try again.')
        setAttempt(current => current + 1)
        return
      }
      setProfile(data)
      if (emailProfilePending) {
        stage = 'finish'
        const { error: accountError } = await supabase.auth.updateUser({
          data: { ...accountData, profile_setup_pending: false },
        })
        if (accountError) throw accountError
      }
    } catch (failure) {
      if (stage === 'profile' && failure.code === '23505') {
        const { data, error } = await supabase.from('profiles').select('username, display_name').eq('id', user.id).maybeSingle()
        if (error) setError('Could not check your saved profile. Reload and try again.')
        else if (data && data.username !== profile?.username) {
          setProfile(data)
          if (emailProfilePending) setError('Your profile changed. Check your details and press Continue again.')
        } else check.markTaken()
      } else {
        setError(setupError(stage, failure))
      }
    } finally {
      setBusy(false)
    }
  }

  if (profile !== undefined && !needsSetup) return children

  return (
    <div className="auth-page" data-theme="dark">
      <div className="auth-card">
        <h1>farlings</h1>
        <p className="auth-subtitle">Bring your world closer.</p>
        {profile === undefined ? (
          error ? (
            <>
              <p className="auth-error" role="alert">{error}</p>
              <button type="button" className="auth-google-button" onClick={() => {
                setError('')
                setAttempt(current => current + 1)
              }}>Retry</button>
            </>
          ) : <p>Loading your profile…</p>
        ) : (
          <>
            <h2>{emailProfilePending ? 'Set up your profile.' : 'Choose your farlings username.'}</h2>
            <form onSubmit={save}>
              <label>
                Your name
                <input disabled={busy} value={name} onChange={event => setName(event.target.value)} autoComplete="name" required />
              </label>
              <label>
                Username
                <input disabled={busy} value={username} onChange={event => setUsername(event.target.value.toLowerCase())}
                  autoComplete="username" autoCapitalize="none" placeholder="Choose a username"
                  minLength={3} maxLength={20} pattern="[a-z0-9_]+"
                  aria-describedby={keepingUsername ? undefined : 'profile-username-hint'} required />
                {!keepingUsername && <span id="profile-username-hint" className={check.hintClass} aria-live="polite">{check.hint}</span>}
              </label>
              {error && <p className="auth-error" role="alert">{error}</p>}
              <button type="submit" disabled={busy || !canSave}>
                {busy ? 'Saving…' : 'Continue'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  )
}
