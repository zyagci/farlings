import { useState } from 'react'
import cityTimezones from 'city-timezones'
import { supabase } from './supabaseClient'
import './Auth.css'

export default function LocationSetup({ user, onDone, editing }) {
  const [city, setCity] = useState(user.user_metadata?.account_city || '')
  const [selected, setSelected] = useState(null)
  const [shareCountry, setShareCountry] = useState(false)
  const [shareTimezone, setShareTimezone] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const query = city.trim()
  const matches = !selected && query.length >= 2
    ? cityTimezones.findFromCityStateProvince(query.replace(/,/g, ' ').replace(/\s+/g, ' '))
      .sort((a, b) => Number(b.city.toLowerCase() === query.toLowerCase())
        - Number(a.city.toLowerCase() === query.toLowerCase()) || (b.pop || 0) - (a.pop || 0))
      .slice(0, 8)
    : []

  async function finish(location) {
    if (busy) return
    if (editing && !location) {
      onDone(user)
      return
    }

    setBusy(true)
    setError('')
    try {
      const data = { location_setup_pending: false }
      if (location) {
        data.account_city = location.city
        data.account_country = location.country
        data.timezone = location.timezone
      }
      if (!editing) {
        const { error } = await supabase.rpc('set_my_shared_timezone', {
          p_timezone: shareTimezone ? location?.timezone ?? null : null,
        })
        if (error) throw error
      }
      if (editing && location) {
        const { data: sharing, error: sharingError } = await supabase.from('profile_shared_timezones')
          .select('timezone').eq('user_id', user.id).maybeSingle()
        if (sharingError && !['PGRST205', '42P01'].includes(sharingError.code)) throw sharingError
        if (sharing && sharing.timezone !== location.timezone) {
          const { error } = await supabase.rpc('set_my_shared_timezone', { p_timezone: location.timezone })
          if (error) throw error
        }
      }
      if (editing && location) {
        const { data: shared, error } = await supabase.from('profile_shared_countries')
          .select('country').eq('user_id', user.id).maybeSingle()
        if (error && !['PGRST205', '42P01'].includes(error.code)) throw error
        if (shared && shared.country !== location.country) {
          const { error } = await supabase.rpc('set_my_shared_country', { p_country: location.country })
          if (error) throw error
        }
      }
      if (!editing) {
        const country = shareCountry ? location?.country ?? null : null
        const { error } = await supabase.rpc('set_my_shared_country', { p_country: country })
        if (error && (country || error.code !== 'PGRST202')) throw error
      }
      const { data: result, error } = await supabase.auth.updateUser({ data })
      if (error) throw error
      onDone(result.user)
    } catch {
      setError('Could not save your location setup. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-page" data-theme={editing ? undefined : 'dark'}>
      <div className="auth-card">
        <h1>farlings</h1>
        <p className="auth-subtitle">Bring your world closer.</p>
        <h2>{editing ? 'Update your city.' : 'Where are you based?'}</h2>
        <p className="auth-description">Choose a city to set your country and world clock automatically.</p>
        <form onSubmit={event => {
          event.preventDefault()
          if (selected) finish(selected)
        }}>
          <label>
            City
            <input value={city} disabled={busy} autoComplete="off" placeholder="Search for a city"
              onChange={event => { setCity(event.target.value); setSelected(null) }} />
          </label>
          {matches.length > 0 && (
            <ul className="auth-city-results" aria-label="Matching cities">
              {matches.map(match => (
                <li key={`${match.city}-${match.iso2}-${match.lat}-${match.lng}`}>
                  <button type="button" onClick={() => { setSelected(match); setCity(match.city) }}>
                    {match.city}, {[match.province, match.country].filter(Boolean).join(', ')}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!selected && query.length >= 2 && matches.length === 0 && (
            <p className="auth-field-hint">No matching city. Try another spelling or continue later.</p>
          )}
          {selected && <p className="auth-message">{selected.country} · {selected.timezone.replaceAll('_', ' ')}</p>}
          {!editing && (
            <label className="auth-timezone-sharing">
              <input type="checkbox" checked={shareTimezone} disabled={busy}
                onChange={event => setShareTimezone(event.target.checked)} />
              Share my time zone with accepted friends
            </label>
          )}
          {!editing && selected && (
            <label className="auth-timezone-sharing">
              <input type="checkbox" checked={shareCountry} disabled={busy}
                onChange={event => setShareCountry(event.target.checked)} />
              Share my country ({selected.country}) with accepted friends
            </label>
          )}
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button type="submit" disabled={busy || !selected}>{busy ? 'Saving…' : 'Save and continue'}</button>
        </form>
        <p className="auth-switch">
          <button type="button" disabled={busy} onClick={() => finish(null)}>
            {editing ? 'Cancel' : 'Continue later'}
          </button>
        </p>
      </div>
    </div>
  )
}
