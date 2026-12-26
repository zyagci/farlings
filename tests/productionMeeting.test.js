import assert from 'node:assert/strict'
import test from 'node:test'
import { localMeetingTime, meetingCalendarFile, meetingFriendTimezone, meetingSlots } from '../src/meetingTimes.js'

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
