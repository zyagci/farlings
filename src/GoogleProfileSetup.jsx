import { useEffect, useState } from 'react'
import { supabase } from './supabaseClient'
import { deviceTimezone, readAccountTimezone } from './accountTimezone'
import { useUsernameCheck } from './signupFields'

export default function GoogleProfileSetup({ user, children }) {
  const [profile, setProfile] = useState(undefined)
  const [name, setName] = useState(user.user_metadata?.full_name || user.user_metadata?.name || '')
  const [username, setUsername] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const needsSetup = profile !== undefined && (!profile || profile.username === user.id)
  const check = useUsernameCheck(username, needsSetup)

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      const { data, error } = await supabase.from('profiles').select('username')
        .eq('id', user.id).maybeSingle().abortSignal(controller.signal)
      if (controller.signal.aborted) return
      if (error) setError('Could not load your profile.')
      else setProfile(data)
    }
    load()
    return () => controller.abort()
  }, [user.id, attempt])

  async function save(event) {
    event.preventDefault()
    if (busy || !needsSetup || !name.trim() || check.status !== 'available') return
    setBusy(true)
    setError('')
    try {
      const { error: accountError } = await supabase.auth.updateUser({
        data: {
          location_setup_pending: true,
          timezone: readAccountTimezone(user) || deviceTimezone(),
        },
      })
      if (accountError) throw accountError
      const fields = { display_name: name.trim(), username }
      const profiles = supabase.from('profiles')
      const query = profile
        ? profiles.update(fields).eq('id', user.id).eq('username', user.id)
        : profiles.insert({ id: user.id, ...fields })
      const { data, error } = await query.select('username').maybeSingle()
      if (error) throw error
      if (data) {
        setProfile(data)
      } else {
        // Another tab may have already replaced the temporary username.
        setAttempt(current => current + 1)
      }
    } catch (failure) {
      if (failure.code === '23505') {
        const { data } = await supabase.from('profiles').select('username').eq('id', user.id).maybeSingle()
        if (data && data.username !== user.id) setProfile(data)
        else check.markTaken()
      } else {
        setError('Could not finish setting up your profile. Try again.')
      }
    } finally {
      setBusy(false)
    }
  }

  if (profile !== undefined && !needsSetup) return children

  return (
    <div className="auth-page">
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
            <h2>Choose your farlings username.</h2>
            <form onSubmit={save}>
              <label>
                Your name
                <input value={name} onChange={event => setName(event.target.value)} autoComplete="name" required />
              </label>
              <label>
                Username
                <input value={username} onChange={event => setUsername(event.target.value.toLowerCase())}
                  autoComplete="username" autoCapitalize="none" placeholder="Choose a username"
                  minLength={3} maxLength={20} pattern="[a-z0-9_]+"
                  aria-describedby="google-username-hint" required />
                <span id="google-username-hint" className={check.hintClass} aria-live="polite">{check.hint}</span>
              </label>
              {error && <p className="auth-error" role="alert">{error}</p>}
              <button type="submit" disabled={busy || !name.trim() || check.status !== 'available'}>
                {busy ? 'Saving…' : 'Continue'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  )
}
