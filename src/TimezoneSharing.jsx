import { useEffect, useState } from 'react'
import { supabase } from './supabaseClient'
import { accountTimezones, deviceTimezone, readAccountTimezone } from './accountTimezone'

export default function TimezoneSharing({ userId, busy }) {
  const [accountZone, setAccountZone] = useState('')
  const [sharedZone, setSharedZone] = useState(undefined)
  const [selection, setSelection] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()

    async function load() {
      const [account, sharing] = await Promise.all([
        supabase.auth.getUser(),
        supabase.from('profile_shared_timezones').select('timezone')
          .eq('user_id', userId).maybeSingle().abortSignal(controller.signal),
      ])
      if (controller.signal.aborted) return
      if (account.error || sharing.error) {
        const missingTable = ['PGRST205', '42P01'].includes(sharing.error?.code)
        setError(missingTable
          ? 'Time zone sharing has not been set up in the connected Supabase project.'
          : 'Could not load your time zone settings.')
        return
      }
      const timezone = readAccountTimezone(account.data.user)
      const shared = sharing.data?.timezone || ''
      setAccountZone(timezone)
      setSharedZone(shared)
      setSelection(timezone || shared || deviceTimezone())
    }

    load()
    return () => controller.abort()
  }, [userId, loadAttempt])

  const ready = sharedZone !== undefined
  const share = Boolean(sharedZone)

  async function saveSharedZone(timezone) {
    const { error } = await supabase.rpc('set_my_shared_timezone', { p_timezone: timezone || null })
    if (error) throw error
    setSharedZone(timezone)
  }

  async function save(timezone, shouldShare) {
    const nextSharedZone = shouldShare ? timezone : ''
    if (busy || saving || !ready || (timezone === accountZone && nextSharedZone === sharedZone)) return
    setSaving(true)
    setError('')
    setMessage('')
    try {
      if (!shouldShare && sharedZone) await saveSharedZone('')
      if (timezone !== accountZone) {
        const { error } = await supabase.auth.updateUser({ data: { timezone } })
        if (error) throw error
        setAccountZone(timezone)
        setSelection(timezone)
      }
      if (shouldShare && nextSharedZone !== sharedZone) await saveSharedZone(nextSharedZone)
      setMessage(shouldShare ? 'Account time zone saved and shared.' : 'Account time zone saved. Sharing is off.')
    } catch {
      setError('Could not save all time zone changes. Change the setting again to retry.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <div className="setting-item">
        <div>
          <h3>Your account time zone</h3>
          {error && <p className="profile-error" role="alert">{error}</p>}
          {(saving || message) && <p className="profile-message" role="status">{saving ? 'Saving…' : message}</p>}
        </div>
        <div className="settings-controls">
          {!ready && error && (
            <button type="button" className="profile-edit-button" disabled={busy} onClick={() => {
              setError('')
              setLoadAttempt(current => current + 1)
            }}>Retry</button>
          )}
          <select aria-label="Account time zone" value={selection}
            disabled={busy || saving || !ready} onChange={event => save(event.target.value, share)}>
            {!selection && <option value="">Loading…</option>}
            {selection && !accountTimezones.includes(selection) && <option value={selection}>{selection}</option>}
            {accountTimezones.map(timezone => (
              <option key={timezone} value={timezone}>{timezone.replaceAll('_', ' ')}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="setting-item">
        <div>
          <h3>Time zone sharing</h3>
          <p id="account-timezone-visibility">This setting shares your time zone with accepted friends. Group sharing is separate.</p>
        </div>
        <div className="settings-controls">
          <label className="settings-checkbox">
            <input type="checkbox" aria-describedby="account-timezone-visibility" checked={share} disabled={busy || saving || !ready}
              onChange={event => save(selection, event.target.checked)} />
            Share my time zone
          </label>
        </div>
      </div>
    </>
  )
}
