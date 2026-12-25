
import { useState } from 'react'
import { supabase } from './supabaseClient'
import './Auth.css'
import { accountTimezones, deviceTimezone } from './accountTimezone'

export default function Auth() {
  const [mode, setMode] = useState('signup')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [username, setUsername] = useState('')
  const [timezone, setTimezone] = useState(deviceTimezone)

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setMessage('')
    setLoading(true)

    try {
      if (mode === 'signup') {
        const { data: isAvailable, error: usernameError } = await supabase
            .rpc('is_username_available', {
                candidate_username: username.trim().toLowerCase(),
            })

            if (usernameError) throw usernameError

            if (!isAvailable) {
            throw new Error('That username is already taken. Try another one!')
}
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              timezone,
              data: {
                display_name: displayName.trim(),
                username: username.trim(),
                },
            },
          },
        })

        if (error) throw error

        setMessage('Check your email for a confirmation link!')
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        })

        if (error) throw error
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h1>farlings</h1>
        <p className="auth-subtitle">
          Bring your world closer.
        </p>

        <h2>
          {mode === 'signup' ? 'Create your account.' : 'Welcome back.'}
        </h2>

        <p className="auth-description">
          {mode === 'signup'
            ? 'No distance is greater than the people who matter.'
            : 'Pick up right where you left off.'}
        </p>

        <form onSubmit={handleSubmit}>
          {mode === 'signup' && (
            <label>
              Your name
              <input
                type="text"
                value={displayName}
                onChange={event => setDisplayName(event.target.value)}
                placeholder="What should we call you?"
                required
              />
            </label>
          )}

          <label>
                Username
                <input
                    type="text"
                    value={username}
                    onChange={event => setUsername(event.target.value.toLowerCase())}
                    placeholder="Choose a username"
                    minLength={3}
                    maxLength={20}
                    pattern="[a-z0-9_]+"
                    title="Use 3–20 lowercase letters, numbers, or underscores."
                    required
                />
                </label>

          <label>
            Email
            <input
              type="email"
              value={email}
              onChange={event => setEmail(event.target.value)}
              placeholder="you@example.com"
              required
            />
          </label>

          <label>
            Password
            <input
              type="password"
              value={password}
              onChange={event => setPassword(event.target.value)}
              placeholder="At least 6 characters"
              minLength={6}
              required
            />
          </label>

          {mode === 'signup' && (
            <label>
              Your time zone
              <select value={timezone} onChange={event => setTimezone(event.target.value)} required>
                {!accountTimezones.includes(timezone) && <option value={timezone}>{timezone}</option>}
                {accountTimezones.map(zone => (
                  <option key={zone} value={zone}>{zone.replaceAll('_', ' ')}</option>
                ))}
              </select>
            </label>
          )}

          {error && <p className="auth-error">{error}</p>}
          {message && <p className="auth-message">{message}</p>}

          <button type="submit" disabled={loading}>
            {loading
              ? 'Please wait...'
              : mode === 'signup'
                ? 'Create account'
                : 'Log in'}
          </button>
        </form>

        <p className="auth-switch">
          {mode === 'signup'
            ? 'Already have an account?'
            : "Don't have an account?"}

          <button
            type="button"
            onClick={() => {
              setMode(mode === 'signup' ? 'login' : 'signup')
              setError('')
              setMessage('')
            }}
          >
            {mode === 'signup' ? 'Log in' : 'Sign up'}
          </button>
        </p>
      </div>
    </div>
  )
}
