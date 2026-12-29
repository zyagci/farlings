import { useState } from 'react'
import PasswordRecovery from './PasswordRecovery'
import LegalLinks from './LegalLinks'
import { supabase } from './supabaseClient'
import { deviceTimezone } from './accountTimezone'
import { resendSignupEmail } from './profileSetup'
import { authRedirectUrl } from './signupFields'
import './Auth.css'

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export default function Auth({ initialMode = 'signup' }) {
  const [mode, setMode] = useState(initialMode)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [confirmationEmail, setConfirmationEmail] = useState('')
  const [resending, setResending] = useState(false)
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(false)

  const signingUp = mode === 'signup'
  const validEmail = emailPattern.test(email.trim())
  const canSignUp = validEmail && password.length >= 6

  async function resendVerification() {
    if (loading) return
    setError('')
    setNotice('')
    if (!confirmationEmail) return
    setLoading(true)
    setResending(true)
    try {
      const { error } = await resendSignupEmail(supabase, confirmationEmail, authRedirectUrl())
      if (error) throw error
      setNotice('If this address still needs verification, check your inbox and spam folder for a new link.')
    } catch (failure) {
      setError(failure.status === 429 || failure.code === 'over_email_send_rate_limit'
        ? 'Please wait before requesting another email. Check your inbox for an earlier link.'
        : 'Could not resend the verification email. Please try again.')
    } finally {
      setLoading(false)
      setResending(false)
    }
  }

  async function signInWithGoogle() {
    if (loading) return
    setError('')
    setNotice('')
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
    setNotice('')
    setLoading(true)

    try {
      if (signingUp) {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: authRedirectUrl(),
            data: {
              timezone: deviceTimezone(),
              location_setup_pending: true,
              profile_setup_pending: true,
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
      if (err.code === 'email_not_confirmed') {
        setConfirmationEmail(email.trim())
        setPassword('')
      } else if (err.code === 'over_email_send_rate_limit') {
        setError('The email sending limit has been reached. Check your inbox for an earlier confirmation link or try again later.')
      } else {
        setError(err.message)
      }
    } finally {
      setLoading(false)
    }
  }

  const resendControl = (
    <div className="auth-resend">
      <button type="button" className="cancel-button" disabled={loading} onClick={resendVerification}>
        {resending ? 'Sending…' : 'Resend verification email'}
      </button>
      {notice && <p role="status" className="auth-message">{notice}</p>}
      {confirmationEmail && error && <p role="alert" className="auth-error">{error}</p>}
    </div>
  )

  return (
    <div className="auth-page" data-theme="dark">
      <div className={signingUp ? 'auth-card auth-card-signup' : 'auth-card'}>
        <header className="auth-heading">
          <h1><a href="/">farlings</a></h1>
          <a className="auth-home-link" href="/">← Home</a>
        </header>
        <p className="auth-subtitle">{signingUp ? 'Make a little room for faraway friends.' : 'See friends’ local times, remember important dates, and find a time to meet.'}</p>

        {mode === 'link-error' || mode === 'recovery' ? (
          <>
            <h2>We couldn’t open this link.</h2>
            <p className="auth-description">It may have expired or already been used.</p>
            <p className="auth-switch"><button type="button" onClick={() => setMode('forgot')}>Request a password reset</button></p>
            <p className="auth-switch"><button type="button" onClick={() => setMode('login')}>Back to login</button></p>
          </>
        ) : mode === 'forgot' ? (
          <PasswordRecovery initialEmail={email} onBack={() => setMode('login')} />
        ) : confirmationEmail ? (
          <>
            <h2>Verify your email</h2>
            <p className="auth-description">
              If registration is available for <strong>{confirmationEmail}</strong>, you’ll receive a confirmation link
              from <strong>supportfarlings@gmail.com</strong>. Check your spam folder if you don’t see it.
              Open it to continue setting up your account.
            </p>
            {resendControl}
            <p className="auth-switch">
              Already verified?
              <button type="button" disabled={loading} onClick={() => {
                setConfirmationEmail('')
                setNotice('')
                setError('')
                setMode('login')
              }}>Log in</button>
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
              <label>
                Email
                <input type="email" value={email} disabled={loading} onChange={event => {
                    setEmail(event.target.value)
                    setNotice('')
                    setError('')
                  }}
                  autoComplete="email" placeholder="you@example.com" required
                  aria-describedby={signingUp && !!email && !validEmail ? 'signup-email-hint' : undefined} />
                {signingUp && email && !validEmail && (
                  <span id="signup-email-hint" aria-live="polite" className="auth-error">Enter a complete email address.</span>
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
                {loading && !resending ? 'Please wait…' : signingUp ? 'Send confirmation email' : 'Log in'}
              </button>
            </form>
            {!signingUp && (
              <p className="auth-switch auth-forgot">
                <button type="button" disabled={loading} onClick={() => {
                  setError('')
                  setPassword('')
                  setMode('forgot')
                }}>Forgot my password?</button>
              </p>
            )}
            <p className="auth-switch">
              {signingUp ? 'Already have an account?' : 'Don’t have an account?'}
              <button type="button" disabled={loading} onClick={() => {
                setNotice('')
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
