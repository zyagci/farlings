import assert from 'node:assert/strict'
import test from 'node:test'
import { googleCalendarUrl, matchingSlot, localMeetingTime, meetingCalendarFile, meetingFriendTimezone, meetingSlots } from '../src/meetingTimes.js'

test('linked friends use only the current shared time zone', () => {
  const friend = { id: 'linked', timezone: 'Europe/Istanbul' }
  const linked = new Set(['linked'])

  assert.equal(meetingFriendTimezone(friend, linked, {}), null)
  assert.equal(meetingFriendTimezone(friend, linked, { linked: { country: 'Türkiye' } }), null)
  assert.equal(meetingFriendTimezone(friend, linked, { linked: { timezone: 'invalid' } }), null)
  assert.equal(meetingFriendTimezone(friend, linked, { linked: { timezone: 'Europe/London' } }), 'Europe/London')
  assert.equal(meetingFriendTimezone(friend, new Set(), {}), 'Europe/Istanbul')
})

test('production planner preserves DST gaps, repeated times, clock format and day rollover', () => {
  const zone = 'America/New_York'
  assert.equal(meetingSlots('2025-03-09', zone).length, 92)

  const fall = meetingSlots('2025-11-02', zone)
  assert.equal(fall.length, 100)
  const repeated = fall.map(time => localMeetingTime(time, zone, '2025-11-02', '12'))
    .filter(time => time.clock === '1:30 AM')
  assert.deepEqual(repeated.map(time => time.offset), ['-04:00', '-05:00'])
  const tokyo = localMeetingTime(Date.parse('2025-11-02T20:00Z'), 'Asia/Tokyo', '2025-11-02', '24')
  assert.equal(tokyo.clock, '05:00')
  assert.equal(tokyo.dayOffset, 1)
})

test('production calendar export records the exact selected UTC time through a DST transition', () => {
  const file = meetingCalendarFile({
    id: 'event', title: 'Coffee, together', details: 'First line\nSecond line',
    start: Date.parse('2025-11-02T05:30Z'), end: Date.parse('2025-11-02T06:30Z'),
    createdAt: Date.parse('2025-11-01T12:00Z'),
  })
  assert.match(file, /DTSTART:20251102T053000Z\r\nDTEND:20251102T063000Z/)
  assert.ok(file.includes('SUMMARY:Coffee\\, together'))
  assert.ok(file.includes('DESCRIPTION:First line\\nSecond line'))
})

test('changing meeting dates keeps local time across offset changes and handles skipped times', () => {
  const zone = 'America/New_York'
  const slots = meetingSlots('2025-03-09', zone)
  const chosen = prior => slots[matchingSlot(slots, zone, prior)]
  assert.equal(chosen(null), Date.parse('2025-03-09T22:00Z'))
  assert.equal(chosen(Date.parse('2025-03-08T20:15Z')), Date.parse('2025-03-09T19:15Z'))
  assert.equal(chosen(Date.parse('2025-03-08T07:15Z')), Date.parse('2025-03-09T07:00Z'))
  assert.equal(matchingSlot([], zone, null), -1)
})

test('both occurrences of a repeated local time stay selectable', () => {
  const zone = 'America/New_York'
  const slots = meetingSlots('2025-11-02', zone)
  for (const instant of ['2025-11-02T05:30Z', '2025-11-02T06:30Z']) {
    const time = Date.parse(instant)
    assert.equal(slots[matchingSlot(slots, zone, time)], time)
  }
})

test('Calendar drafts preserve elapsed duration across DST and date boundaries', () => {
  for (const [timezone, date, slot, dates] of [
    ['America/New_York', '2026-03-08', 6, '20260308T063000Z/20260308T073000Z'],
    ['America/New_York', '2026-11-01', 6, '20261101T053000Z/20261101T063000Z'],
    ['America/New_York', '2026-11-01', 10, '20261101T063000Z/20261101T073000Z'],
    ['Asia/Kathmandu', '2026-12-30', 0, '20261229T181500Z/20261229T191500Z'],
  ]) {
    const start = meetingSlots(date, timezone)[slot]
    const title = 'Catch up & plan + ☕'
    const details = '60 minutes\nYou & friends'
    const url = new URL(googleCalendarUrl({ title, start, end: start + 3600000, timezone, details }))
    assert.equal(url.origin + url.pathname, 'https://calendar.google.com/calendar/render')
    assert.deepEqual(Object.fromEntries(url.searchParams), {
      action: 'TEMPLATE', text: title, dates, ctz: timezone, details,
    })
  }
})
