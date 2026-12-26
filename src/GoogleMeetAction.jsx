import { useEffect, useRef, useState } from 'react'
import { createOrCheckGoogleMeet, googleEventLink, googleMeetError, loadGoogleIdentity, requestCalendarAccess } from './googleMeet'

const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim()

export default function GoogleMeetAction({ title, start, end, timezone, googleUrl, onBusyChange }) {
  const key = JSON.stringify([title, start, end, timezone])
  const [attempts, setAttempts] = useState(() => new Map())
  const busy = useRef(false)
  const [identity, setIdentity] = useState(null)
  const [identityError, setIdentityError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [status, setStatus] = useState(null)
  const [copyStatus, setCopyStatus] = useState(null)

  useEffect(() => {
    if (!clientId) return
    let active = true
    loadGoogleIdentity().then(
      oauth => { if (active) setIdentity(oauth) },
      error => { if (active) setIdentityError(error.message) },
    )
    return () => { active = false }
  }, [loadAttempt])

  const attempt = attempts.get(key)
  const current = status?.key === key ? status : null
  const link = attempt?.link
  const eventUrl = googleEventLink(attempt?.event)

  async function createMeet() {
    if (!identity || busy.current || attempt?.link || attempt?.failed) return
    const record = attempt ? { ...attempt } : { id: crypto.randomUUID().replaceAll('-', ''), lookupOnly: false }
    function saveAttempt() {
      const snapshot = { ...record }
      setAttempts(current => new Map(current).set(key, snapshot))
    }
    busy.current = true
    onBusyChange(true)
    setCopyStatus(null)
    setStatus({ key, progress: 'Connecting to Google Calendar…' })

    try {
      const accessToken = await requestCalendarAccess(identity, clientId, record.event?.organizer?.email)
      setStatus({ key, progress: record.lookupOnly ? 'Checking the calendar event…' : 'Creating the calendar event…' })
      const result = await createOrCheckGoogleMeet({
        attempt: record, plan: { title, start, end, timezone }, accessToken,
        onPending: () => {
          saveAttempt()
          setStatus({ key, progress: 'Waiting for Google to generate the Meet link…' })
        },
      })
      Object.assign(record, result)
      setStatus({
        key,
        error: result.failed ? 'The event was created, but Google could not add Meet. Open the event in Calendar to add conferencing there.' : '',
        message: result.pending ? 'The event exists. Google is still generating the Meet link.' : '',
      })
    } catch (error) {
      setStatus({ key, error: googleMeetError(error) })
    } finally {
      saveAttempt()
      busy.current = false
      onBusyChange(false)
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link)
      setCopyStatus({ link, copied: true })
    } catch {
      setCopyStatus({ link, copied: false })
    }
  }

  return (
    <div className="meeting-google">
      <div className="meeting-export-actions">
        {clientId && !link && !attempt?.failed && (
          <button type="button" className="add-button" aria-describedby="meet-privacy-disclosure" disabled={!identity || Boolean(current?.progress)} onClick={createMeet}>
            {attempt?.lookupOnly && !current?.progress ? 'Check Meet link' : 'Create Google Meet'}
          </button>
        )}
        {!current?.progress && (
          <a className="cancel-button" href={eventUrl || (attempt?.lookupOnly ? 'https://calendar.google.com/' : googleUrl)}
            target="_blank" rel="noopener noreferrer">
            {eventUrl ? 'Open event in Google Calendar' : 'Open in Google Calendar'}
          </a>
        )}
        {link && <button type="button" className="cancel-button" onClick={copyLink}>Copy Meet link</button>}
      </div>
      {clientId && !link && !attempt?.failed && (
        <p id="meet-privacy-disclosure" className="section-subtitle legal-context">
          Google Calendar permission lets farlings create this event and check its Meet link.
          {' '}<a href="/privacy#google-data" target="_blank" rel="noopener noreferrer">Privacy Policy</a>
        </p>
      )}
      {clientId && !identity && !identityError && <p className="section-subtitle" role="status">Loading Google Meet…</p>}
      {identityError && (
        <>
          <p className="profile-error" role="alert">{identityError}</p>
          <button type="button" className="cancel-button meeting-retry" onClick={() => {
            setIdentityError('')
            setLoadAttempt(previous => previous + 1)
          }}>Retry loading Google Meet</button>
        </>
      )}
      {(current?.progress || current?.message) && (
        <p className="section-subtitle" role="status">{current.progress || current.message}</p>
      )}
      {current?.error && <p className="profile-error" role="alert">{current.error}</p>}
      {link && (
        <>
          <label className="meeting-field meeting-link">Google Meet link
            <input type="url" readOnly value={link} onFocus={event => event.currentTarget.select()} />
          </label>
          {copyStatus?.link === link && (
            <p role="status" className="section-subtitle">
              {copyStatus.copied ? 'Meet link copied.' : 'Select the link above to copy it manually.'}
            </p>
          )}
        </>
      )}
      {!clientId && (
        <p className="section-subtitle">For a video call, add Google Meet in Calendar before saving.</p>
      )}
    </div>
  )
}
