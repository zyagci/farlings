import assert from 'node:assert/strict'
import test from 'node:test'
import { friendMapMarkers } from '../src/friendMapMarkers.js'

test('groups shared countries and maps saved cities without inferring locations from time zones', () => {
  const markers = friendMapMarkers([
    { name: 'Ada', country: 'Türkiye' },
    { name: 'Deniz', country: 'Turkey' },
    { name: 'Robin', country: 'United States', city: 'New York' },
    { name: 'Lee', country: 'Location unset', timezone: 'Europe/Istanbul' },
    { name: 'You', country: 'France', isYou: true },
  ])

  assert.deepEqual(markers.map(marker => marker.names), [['Ada', 'Deniz'], ['Robin']])
  assert.ok(markers.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y)))
  assert.ok(markers[1].x < markers[0].x)
})

test('marks your saved city separately when it overlaps a friend', () => {
  const location = { city: 'Istanbul', country: 'Türkiye' }
  const markers = friendMapMarkers([{ ...location, name: 'Ada' }], location)

  assert.equal(markers.length, 2)
  assert.equal(markers[1].isYou, true)
  assert.equal(markers[1].overlapsFriend, true)
  assert.deepEqual(markers[1].names, ['You’re here!'])
})
