import { useState } from 'react'
import LegalLinks from './LegalLinks'
import { supabase } from './supabaseClient'
import { deviceTimezone } from './accountTimezone'
import { authRedirectUrl, useUsernameCheck } from './signupFields'
import './Auth.css'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function Auth({ initialMode = 'signup' }) {
  const [mode, setMode] = useState(initialMode)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [username, setUsername] = useState('')
  const [error, setError] = useState('')
  const [confirmationEmail, setConfirmationEmail] = useState('')
  const [loading, setLoading] = useState(false)

  const signingUp = mode === 'signup'
  const usernameCheck = useUsernameCheck(username, signingUp)
  const validEmail = emailPattern.test(email.trim())
  const canSignUp = displayName.trim() && usernameCheck.status === 'available' && validEmail && password.length >= 6

  async function signInWithGoogle() {
    if (loading) return
    setError('')
    setLoading(true)
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: authRedirectUrl() },
      })
      if (error) throw error
    } catch {
      setError('Could not start Google sign-in. Please try again.')
      setLoading(false)
    }
  }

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
          usernameCheck.markTaken()
          return
        }

        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: authRedirectUrl(),
            data: {
              timezone: deviceTimezone(),
              location_setup_pending: true,
              display_name: displayName.trim(),
              username,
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
      if (err.code === 'over_email_send_rate_limit') {
        setError('The email sending limit has been reached. Check your inbox for an earlier confirmation link or try again later.')
      } else {
        setError(err.message)
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h1><a className="auth-home-link" href="/">farlings</a></h1>
        <p className="auth-subtitle">See friends’ local times, remember important dates, and find a time to meet.</p>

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
            <button type="button" className="auth-google-button auth-google-primary"
              disabled={loading} onClick={signInWithGoogle}>
              Continue with Google
            </button>
            <p className="auth-email-divider">or continue with email</p>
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
                      className={usernameCheck.hintClass}>
                      {usernameCheck.hint}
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
                setError('')
              }}>{signingUp ? 'Log in' : 'Sign up'}</button>
            </p>
          </>
        )}
        <LegalLinks />
      </div>
    </div>
  )
}
