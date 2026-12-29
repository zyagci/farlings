import { useEffect, useState } from 'react'
import { supabase } from './supabaseClient'

export default function CountrySharing({ userId, country, busy }) {
  const [sharedCountry, setSharedCountry] = useState(undefined)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    async function load() {
      const { data, error } = await supabase.from('profile_shared_countries')
        .select('country').eq('user_id', userId).maybeSingle().abortSignal(controller.signal)
      if (controller.signal.aborted) return
      if (error) {
        setError('Could not load country sharing.')
        return
      }
      setSharedCountry(data?.country ?? null)
    }

    load()
    return () => controller.abort()
  }, [userId, loadAttempt])

  async function save(share) {
    setSaving(true)
    setError('')
    const nextCountry = share ? country : null
    try {
      const { error } = await supabase.rpc('set_my_shared_country', { p_country: nextCountry })
      if (error) throw error
      setSharedCountry(nextCountry)
    } catch {
      setError('Could not save country sharing. Try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="setting-item">
      <div>
        <h3>Country sharing</h3>
        <p>{country ? 'This setting shares your country with accepted friends. Group sharing is separate.' : 'Set your city to choose a country to share.'}</p>
        {error && <p className="profile-error" role="alert">{error}</p>}
      </div>
      <div className="settings-controls">
        {sharedCountry === undefined && error && (
          <button type="button" className="profile-edit-button" disabled={busy} onClick={() => {
            setError('')
            setLoadAttempt(attempt => attempt + 1)
          }}>Retry</button>
        )}
        <label className="settings-checkbox">
          <input type="checkbox" checked={Boolean(sharedCountry)}
            disabled={busy || saving || sharedCountry === undefined || (!country && !sharedCountry)}
            onChange={event => save(event.target.checked)} />
          {country ? `Share my country (${country})` : 'Share my country'}
        </label>
      </div>
    </div>
  )
}
