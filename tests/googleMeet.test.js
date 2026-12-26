import assert from 'node:assert/strict'
import test from 'node:test'
import { calendarEventBody, calendarScope, createOrCheckGoogleMeet, googleMeetError, requestCalendarAccess } from '../src/googleMeet.js'

const id = '0123456789abcdef0123456789abcdef'
const plan = {
  title: 'Time together',
  start: Date.parse('2025-11-02T05:30:00Z'),
  end: Date.parse('2025-11-02T06:30:00Z'),
  timezone: 'America/New_York',
}
const pending = { id, conferenceData: { createRequest: { status: { statusCode: 'pending' } } } }
const ready = { id, conferenceData: { entryPoints: [
  { entryPointType: 'phone', uri: 'tel:+10000000000' },
  { entryPointType: 'video', uri: 'https://meet.google.com/abc-defg-hij' },
] } }

function fakeCalendar(responses) {
  const calls = []
  return {
    calls,
    fetcher: async (url, options) => {
      calls.push({ url, ...options })
      const next = responses.shift()
      if (next instanceof Error) throw next
      assert.ok(next !== undefined, 'Unexpected Calendar request')
      const [status, body] = next
      return { ok: status >= 200 && status < 300, status, json: async () => body }
    },
  }
}

function run(attempt, api, onPending = () => {}) {
  return createOrCheckGoogleMeet({
    attempt, plan, accessToken: 'fake-token', onPending,
    fetcher: api.fetcher, pause: async () => {},
  })
}

test('event payload preserves exact time and requests a fresh Meet without attendees', () => {
  const event = calendarEventBody({ ...plan, id })
  assert.deepEqual(event.start, { dateTime: '2025-11-02T05:30:00.000Z', timeZone: plan.timezone })
  assert.deepEqual(event.end, { dateTime: '2025-11-02T06:30:00.000Z', timeZone: plan.timezone })
  assert.deepEqual(event.conferenceData.createRequest, { requestId: id, conferenceSolutionKey: { type: 'hangoutsMeet' } })
  assert.ok(!('attendees' in event))
})

test('one insert on the primary calendar is followed by read-only polling until Meet is ready', async () => {
  const api = fakeCalendar([[200, pending], [200, pending], [200, ready]])
  const attempt = { id }
  let updates = 0
  const result = await run(attempt, api, () => updates++)
  assert.deepEqual(result, { link: 'https://meet.google.com/abc-defg-hij' })
  assert.equal(updates, 2)
  assert.match(api.calls[0].url, /\/primary\/events\?conferenceDataVersion=1&sendUpdates=none$/)
  assert.equal(api.calls[0].method, 'POST')
  assert.equal(api.calls[0].headers.Authorization, 'Bearer fake-token')
  assert.equal(JSON.parse(api.calls[0].body).id, id)
  assert.ok(api.calls.slice(1).every(call => !call.method && call.url.endsWith(id)))
})

test('uncertain creation and retries only look up the original event ID', async () => {
  const api = fakeCalendar([new TypeError('Connection lost'), [404], [200, ready]])
  const attempt = { id }
  await assert.rejects(run(attempt, api), /could not find this event/)
  assert.equal(attempt.lookupOnly, true)
  assert.equal((await run(attempt, api)).link, 'https://meet.google.com/abc-defg-hij')
  assert.equal(api.calls.filter(call => call.method === 'POST').length, 1)
})

test('an expired token during polling preserves the event and a later retry resumes polling', async () => {
  const api = fakeCalendar([[200, pending], [401], [200, ready]])
  const attempt = { id }
  await assert.rejects(run(attempt, api), error => /access expired/.test(googleMeetError(error)))
  assert.equal(attempt.event.id, id)
  assert.equal((await run(attempt, api)).link, 'https://meet.google.com/abc-defg-hij')
  assert.equal(api.calls.filter(call => call.method === 'POST').length, 1)
})

test('an authorization rejection before creation allows retrying the same event ID', async () => {
  const api = fakeCalendar([[401], [200, ready]])
  const attempt = { id }
  await assert.rejects(run(attempt, api), /access expired/)
  assert.equal(attempt.lookupOnly, false)
  await run(attempt, api)
  assert.deepEqual(api.calls.map(call => JSON.parse(call.body).id), [id, id])
})

test('polling stops after the time budget and classifies conference failures', async () => {
  const api = fakeCalendar(Array.from({ length: 6 }, () => [200, pending]))
  const attempt = { id }
  assert.deepEqual(await run(attempt, api), { pending: true })
  const failed = { conferenceData: { createRequest: { status: { statusCode: 'failure' } } } }
  assert.deepEqual(await run(attempt, fakeCalendar([[200, failed]])), { failed: true })
})

test('OAuth requests only the Calendar scope and distinguishes denied consent and popup errors', async () => {
  function oauth(result, allowed = true, popupError = false) {
    return {
      hasGrantedAllScopes: (_response, scope) => allowed && scope === calendarScope,
      initTokenClient(config) {
        assert.equal(config.scope, calendarScope)
        assert.equal(config.client_id, 'public-client-id')
        assert.equal(config.include_granted_scopes, false)
        return {
          requestAccessToken: ({ prompt }) => {
            assert.equal(prompt, 'select_account')
            if (popupError) config.error_callback(result)
            else config.callback(result)
          },
        }
      },
    }
  }
  assert.equal(await requestCalendarAccess(oauth({ access_token: 'temporary' }), 'public-client-id'), 'temporary')
  await assert.rejects(requestCalendarAccess(oauth({ error: 'access_denied' }), 'public-client-id'), /permission was declined/)
  await assert.rejects(requestCalendarAccess(oauth({ access_token: 'temporary' }, false), 'public-client-id'), /permission was declined/)
  await assert.rejects(requestCalendarAccess(oauth({ type: 'popup_closed' }, true, true), 'public-client-id'), /window was closed/)
})
