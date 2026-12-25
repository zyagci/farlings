import test from 'node:test'
import assert from 'node:assert/strict'
import { findFriendLocations } from '../src/friendLocations.js'

test('state names and USPS abbreviations can fill a single-zone state', () => {
  for (const query of ['California', 'CA']) {
    const [state] = findFriendLocations(query)
    assert.equal(state.city, 'California')
    assert.equal(state.timezone, 'America/Los_Angeles')
  }
})

test('city and state lookup finds the correct city despite duplicate names', () => {
  const [city] = findFriendLocations('Los Angeles, CA')
  assert.equal(city.city, 'Los Angeles, California')
  assert.equal(city.timezone, 'America/Los_Angeles')
})

test('states spanning time zones return choices for each zone', () => {
  const choices = findFriendLocations('Florida')
  assert(choices.some(choice => choice.timezone === 'America/New_York'))
  assert(choices.some(choice => choice.timezone === 'America/Chicago'))
})
