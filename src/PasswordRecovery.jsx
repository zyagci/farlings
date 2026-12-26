import { useState } from 'react'
import { supabase } from './supabaseClient'
import { authRedirectUrl } from './signupFields'

export default function PasswordRecovery({ initialEmail = '', user, onBack, onDone }) {
  const [email, setEmail] = useState(initialEmail)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [complete, setComplete] = useState(false)

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    if (user && password !== confirm) {
      setError('The passwords don’t match. Please check both fields.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const { error } = user
        ? await supabase.auth.updateUser({ password })
        : await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: authRedirectUrl() })
      if (error) throw error
      setPassword('')
      setConfirm('')
      setComplete(true)
    } catch (failure) {
      setError(user ? failure.message : 'Couldn’t send the link. Please try again in a moment.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <h2>{user ? (complete ? 'Password updated.' : 'Choose a new password.') :
        (complete ? 'Check your inbox.' : 'Forgot your password?')}</h2>
      {complete ? (
        <>
          {!user && <p className="auth-description" role="status">
            If there’s an account for <strong>{email.trim()}</strong>, we’ll send a link to verify your email and reset your password. Check your spam folder too.
          </p>}
          <p className="auth-switch">
            <button type="button" onClick={user ? onDone : () => setComplete(false)}>
              {user ? 'Continue to farlings' : 'Try another email'}
            </button>
          </p>
        </>
      ) : (
        <form onSubmit={submit}>
          {user ? (
            <>
              <p className="auth-message">Email verified for {user.email}</p>
              <label>New password
                <input type="password" autoComplete="new-password" required minLength={6}
                  placeholder="At least 6 characters" value={password} onChange={e => setPassword(e.target.value)} />
              </label>
              <label>Confirm new password
                <input type="password" autoComplete="new-password" required minLength={6}
                  value={confirm} onChange={e => setConfirm(e.target.value)} />
              </label>
            </>
          ) : (
            <label>Email
              <input type="email" autoComplete="email" required disabled={busy}
                placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} />
            </label>
          )}
          {error && <p role="alert" className="auth-error">{error}</p>}
          <button type="submit" disabled={busy}>
            {busy ? 'Please wait…' : user ? 'Update password' : 'Send reset link'}
          </button>
        </form>
      )}
      {!user && <p className="auth-switch"><button type="button" disabled={busy} onClick={onBack}>Back to login</button></p>}
    </>
  )
}
