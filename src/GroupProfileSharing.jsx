import { useEffect, useState } from 'react'
import { supabase } from './supabaseClient'

const fields = [['timezone', 'Time zone'], ['country', 'Country'], ['city', 'City']]

export default function GroupProfileSharing({ userId, busy, ...values }) {
  const [shared, setShared] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      const { data, error } = await supabase.from('group_profile_sharing')
        .select('timezone,country,city').eq('user_id', userId).abortSignal(controller.signal).maybeSingle()
      if (controller.signal.aborted) return
      if (error) setError('Couldn’t load group sharing.')
      else setShared(data || {})
    }
    load()
    return () => controller.abort()
  }, [userId, attempt])

  async function save(field, value) {
    setSaving(true)
    setError('')
    try {
      const { data, error } = await supabase.from('group_profile_sharing')
        .upsert({ user_id: userId, [field]: value }, { onConflict: 'user_id' })
        .select('timezone,country,city').single()
      if (error) throw error
      setShared(data)
    } catch {
      setError('Couldn’t confirm this change. Refresh to check your sharing settings.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="setting-item">
      <div>
        <h3>Share with groups</h3>
        <p>Owners and members of all your current and future shared groups can see what you select. Turn an option off to stop sharing it.</p>
        <p>Changing your profile won’t update these details automatically.</p>
        {error && <p role="alert" className="profile-error">{error}</p>}
      </div>
      <div className="settings-controls group-privacy">
        {!shared && (error
          ? <button className="profile-edit-button" onClick={() => { setError(''); setAttempt(n => n + 1) }}>Retry</button>
          : <p role="status">Loading preferences…</p>)}
        {shared && fields.map(([field, label]) => {
          const current = shared[field]
          const value = values[field]
          return (
            <div key={field}>
              <label className="settings-checkbox">
                <input type="checkbox" checked={Boolean(current)} disabled={busy || saving || (!current && !value)}
                  onChange={event => save(field, event.target.checked ? value : null)} />
                {label} · {current || value || 'Not set'}
              </label>
              {current && value && current !== value && (
                <button className="group-sharing-text-button" disabled={saving || busy}
                  onClick={() => save(field, value)}>Update to {value}</button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
