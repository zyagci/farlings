import { useEffect, useState } from 'react'
import { supabase } from './supabaseClient'
import { deviceTimezone } from './accountTimezone'
import './Auth.css'

const usernamePattern = /^[a-z0-9_]{3,20}$/
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function Auth() {
  const [mode, setMode] = useState('signup')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [username, setUsername] = useState('')
  const [usernameCheck, setUsernameCheck] = useState(null)
  const [error, setError] = useState('')
  const [confirmationEmail, setConfirmationEmail] = useState('')
  const [loading, setLoading] = useState(false)

  const signingUp = mode === 'signup'
  const validUsername = usernamePattern.test(username)
  const validEmail = emailPattern.test(email.trim())
  const usernameStatus = usernameCheck?.name === username ? usernameCheck.status : null
  const canSignUp = displayName.trim() && usernameStatus === 'available' && validEmail && password.length >= 6

  useEffect(() => {
    if (!signingUp || !validUsername) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      const { data, error } = await supabase
        .rpc('is_username_available', { candidate_username: username })
        .abortSignal(controller.signal)
      if (controller.signal.aborted) return
      setUsernameCheck({ name: username, status: error ? 'error' : data ? 'available' : 'taken' })
    }, 400)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [signingUp, username, validUsername])

  async function handleSubmit(event) {
    event.preventDefault()
    if (loading || (signingUp && !canSignUp)) return
    setError('')
    setLoading(true)

    try {
      if (signingUp) {
        // Recheck at registration in case availability changed while filling in the form.
        const { data: available, error: checkError } = await supabase
          .rpc('is_username_available', { candidate_username: username })
        if (checkError) throw checkError
        if (!available) {
          setUsernameCheck({ name: username, status: 'taken' })
          return
        }

        const redirect = new URL(window.location.href)
        redirect.hash = ''
        for (const key of [...redirect.searchParams.keys()]) {
          if (key !== 'friendInvite' && key !== 'groupInvite') redirect.searchParams.delete(key)
        }

        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: redirect.href,
            data: {
              timezone: deviceTimezone(),
              location_setup_pending: true,
              data: {
                display_name: displayName.trim(),
                username,
              },
            },
          },
        })
        if (error) throw error
        if (!data.session) {
          setConfirmationEmail(email.trim())
          setPassword('')
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
        if (error) throw error
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const usernameHint = !validUsername
    ? 'Use 3–20 lowercase letters, numbers, or underscores.'
    : {
        available: 'Username available.',
        taken: 'This username is taken.',
        error: 'Could not check availability. Try editing the username.',
      }[usernameStatus] ?? 'Checking availability…'

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h1>farlings</h1>
        <p className="auth-subtitle">Bring your world closer.</p>

        {confirmationEmail ? (
          <>
            <h2>Verify your email</h2>
            <p className="auth-description">
              If registration is available for <strong>{confirmationEmail}</strong>, you’ll receive a confirmation link.
              Open it to continue setting up your account.
            </p>
            <p className="auth-switch">
              Already verified?
              <button type="button" onClick={() => { setConfirmationEmail(''); setMode('login') }}>Log in</button>
            </p>
          </>
        ) : (
          <>
            <h2>{signingUp ? 'Create your account.' : 'Welcome back.'}</h2>
            <form onSubmit={handleSubmit}>
              {signingUp && (
                <>
                  <label>
                    Your name
                    <input value={displayName} onChange={event => setDisplayName(event.target.value)}
                      autoComplete="name" placeholder="What should we call you?" required />
                  </label>
                  <label>
                    Username
                    <input value={username} onChange={event => setUsername(event.target.value.toLowerCase())}
                      autoComplete="username" autoCapitalize="none" placeholder="Choose a username"
                      minLength={3} maxLength={20}
                      pattern="[a-z0-9_]+" aria-describedby="signup-username-hint" required />
                    <span id="signup-username-hint" aria-live="polite"
                      className={usernameStatus === 'available' ? 'auth-message'
                        : ['taken', 'error'].includes(usernameStatus) ? 'auth-error' : 'auth-field-hint'}>
                      {usernameHint}
                    </span>
                  </label>
                </>
              )}
              <label>
                Email
                <input type="email" value={email} onChange={event => setEmail(event.target.value)}
                  autoComplete="email" placeholder="you@example.com" required
                  aria-describedby={signingUp ? 'signup-email-hint' : undefined} />
                {signingUp && (
                  <span id="signup-email-hint" aria-live="polite"
                    className={email && !validEmail ? 'auth-error' : 'auth-field-hint'}>
                    {email && !validEmail ? 'Enter a complete email address.' : 'We’ll email you a confirmation link.'}
                  </span>
                )}
              </label>
              <label>
                Password
                <input type="password" value={password} onChange={event => setPassword(event.target.value)}
                  autoComplete={signingUp ? 'new-password' : 'current-password'}
                  placeholder="At least 6 characters" minLength={6} required />
              </label>
              {error && <p className="auth-error" role="alert">{error}</p>}
              <button type="submit" disabled={loading || (signingUp && !canSignUp)}>
                {loading ? 'Please wait…' : signingUp ? 'Send confirmation email' : 'Log in'}
              </button>
            </form>
            <p className="auth-switch">
              {signingUp ? 'Already have an account?' : 'Don’t have an account?'}
              <button type="button" disabled={loading} onClick={() => {
                setMode(signingUp ? 'login' : 'signup')
                setUsernameCheck(null)
                setError('')
              }}>{signingUp ? 'Log in' : 'Sign up'}</button>
            </p>
          </>
        )}
      </div>
    </div>
  )
}
