export const calendarScope = 'https://www.googleapis.com/auth/calendar.events.owned'
const calendarEvents = 'https://www.googleapis.com/calendar/v3/calendars/primary/events'
const identityScript = 'https://accounts.google.com/gsi/client'
let identityLoading

export function loadGoogleIdentity() {
  if (window.google?.accounts?.oauth2) return Promise.resolve(window.google.accounts.oauth2)
  if (!identityLoading) {
    identityLoading = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = identityScript
      script.async = true
      const timeout = window.setTimeout(fail, 12_000)

      function fail() {
        window.clearTimeout(timeout)
        script.remove()
        reject(new Error('Google sign-in could not load. Try again or open Google Calendar directly.'))
      }

      script.onload = () => {
        if (!window.google?.accounts?.oauth2) {
          fail()
          return
        }
        window.clearTimeout(timeout)
        resolve(window.google.accounts.oauth2)
      }
      script.onerror = fail
      document.head.append(script)
    }).catch(error => {
      identityLoading = undefined
      throw error
    })
  }
  return identityLoading
}

export function requestCalendarAccess(oauth, clientId, hint) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Google authorization timed out. Try again.')), 120_000)
    function fail(message) {
      clearTimeout(timeout)
      reject(new Error(message))
    }

    try {
      const client = oauth.initTokenClient({
        client_id: clientId,
        scope: calendarScope,
        include_granted_scopes: false,
        hint,
        callback: response => {
          if (response.error === 'access_denied') {
            fail('Calendar permission was declined. You can try again or open Google Calendar directly.')
            return
          }
          if (response.error || !response.access_token) {
            fail('Google could not authorize Calendar access. Check your account and try again.')
            return
          }
          if (!oauth.hasGrantedAllScopes(response, calendarScope)) {
            fail('Calendar permission was declined. You can try again or open Google Calendar directly.')
            return
          }
          clearTimeout(timeout)
          resolve(response.access_token)
        },
        error_callback: ({ type }) => {
          fail(type === 'popup_failed_to_open'
            ? 'Google’s sign-in window was blocked. Allow pop-ups for farlings and try again.'
            : type === 'popup_closed'
              ? 'The Google sign-in window was closed. Try again when you’re ready.'
              : 'The Google sign-in window could not complete authorization. Try again.')
        },
      })
      client.requestAccessToken({ prompt: hint ? '' : 'select_account' })
    } catch {
      fail('Google Calendar authorization could not open. Try again.')
    }
  })
}

class CalendarError extends Error {
  constructor(status) {
    super(calendarErrorMessage(status))
    this.status = status
  }
}

function calendarErrorMessage(status) {
  if (status === 401) return 'Google Calendar access expired. Click again to reconnect.'
  if (status === 403) return 'Google denied Calendar access. Check your permissions or try another Google account.'
  if (status === 404) return 'Google Calendar could not find your primary calendar. Try another Google account.'
  if (status === 429) return 'Google Calendar is busy. Wait a moment and try again.'
  if (status === 400) return 'Google Calendar could not accept this event or add Meet. Check the details or use Google Calendar directly.'
  return 'Google Calendar could not confirm the request. Try again in a moment.'
}

async function requestCalendar(url, accessToken, options, fetcher) {
  const response = await fetcher(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(options?.body ? { 'Content-Type': 'application/json' } : {}),
    },
    signal: AbortSignal.timeout(12_000),
  })
  if (!response.ok) throw new CalendarError(response.status)
  return response.json()
}

export function calendarEventBody({ id, title, start, end, timezone }) {
  return {
    id,
    summary: title,
    start: { dateTime: new Date(start).toISOString(), timeZone: timezone },
    end: { dateTime: new Date(end).toISOString(), timeZone: timezone },
    conferenceData: {
      createRequest: {
        requestId: id,
        conferenceSolutionKey: { type: 'hangoutsMeet' },
      },
    },
  }
}

function meetLink(event) {
  const video = event.conferenceData?.entryPoints?.find(point => point.entryPointType === 'video')
  const url = video?.uri ?? event.hangoutLink
  return typeof url === 'string' && /^https:\/\/meet\.google\.com\/[a-z0-9-]+\/?$/i.test(url) ? url : ''
}

export function googleEventLink(event) {
  const url = event?.htmlLink
  return typeof url === 'string' && /^https:\/\/(calendar\.google\.com\/|www\.google\.com\/calendar\/)/i.test(url)
    ? url : ''
}

export async function createOrCheckGoogleMeet({
  attempt, plan, accessToken, onPending, fetcher = fetch,
  pause = delay => new Promise(resolve => setTimeout(resolve, delay)),
}) {
  const eventUrl = `${calendarEvents}/${encodeURIComponent(attempt.id)}`
  async function checkEvent() {
    try {
      return await requestCalendar(eventUrl, accessToken, undefined, fetcher)
    } catch (error) {
      if (error.status === 404) {
        throw new Error('Google could not find this event. Check the same Google account or look for the event in Calendar before trying again.', { cause: error })
      }
      throw error
    }
  }

  let event
  if (attempt.lookupOnly) {
    event = await checkEvent()
  } else {
    // If the response is lost, later clicks may only look up this ID.
    // This also avoids creating a second event after an account switch.
    attempt.lookupOnly = true
    try {
      event = await requestCalendar(`${calendarEvents}?conferenceDataVersion=1&sendUpdates=none`, accessToken, {
        method: 'POST',
        body: JSON.stringify(calendarEventBody({ ...plan, id: attempt.id })),
      }, fetcher)
    } catch (error) {
      if ([400, 401, 403, 404, 429].includes(error.status)) {
        attempt.lookupOnly = false
        throw error
      }
      event = await checkEvent()
    }
  }

  for (let retry = 0; ; retry += 1) {
    attempt.event = event
    const status = event.conferenceData?.createRequest?.status?.statusCode
    const link = meetLink(event)
    if (link && status !== 'pending') return { link }
    if (status === 'failure') return { failed: true }
    onPending()
    if (retry === 5) return { pending: true }
    await pause(1200 + retry * 400)
    event = await checkEvent()
  }
}

export function googleMeetError(error) {
  if (error instanceof CalendarError) return error.message
  if (error.name === 'TypeError' || error.name === 'TimeoutError') {
    return 'Could not reach Google Calendar. Check your connection and try again.'
  }
  return error.message || 'Google Meet could not be created. Try again.'
}
