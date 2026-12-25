import test from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'
import {
  changeFriends, changeMemberships, deleteFriend, mapFriend, saveFriend, snapshot,
} from '../src/friendChanges.js'

const fields = { name: 'Sam', city: 'Paris', country: 'France', timezone: 'Europe/Paris', color: '#abcdef' }
const row = { ...fields, id: 'server-id', legacy_id: null, is_favorite: false }

function mockClient(requests, status = 200) {
  return createClient('https://example.invalid', 'test-only', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (url, options) => {
        requests.push({ url, method: options.method, body: options.body && JSON.parse(options.body) })
        const result = status === 200 ? row : { message: 'No matching row' }
        return new globalThis.Response(JSON.stringify(result), { status })
      },
    },
  })
}

test('inserts with owner and scopes edits and deletes to both owner and friend', async () => {
  const requests = []
  const client = mockClient(requests)
  const saved = await saveFriend(client, 'owner', null, fields)
  assert.equal(saved.id, row.id)
  await saveFriend(client, 'owner', saved, fields)
  await deleteFriend(client, 'owner', saved.id)
  assert.deepEqual(requests.map(r => r.method), ['POST', 'PATCH', 'DELETE'])
  assert.deepEqual(requests[0].body, { ...fields, owner_id: 'owner', is_favorite: false })
  assert.deepEqual(requests[1].body, fields)
  for (const { url } of requests.slice(1)) {
    assert.match(url, /owner_id=eq\.owner/)
    assert.match(url, /[?&]id=eq\.server-id/)
  }
})

test('failed writes reject and deleting a local friend skips the network', async () => {
  const requests = []
  const client = mockClient(requests, 406)
  await assert.rejects(saveFriend(client, 'owner', null, fields))
  await assert.rejects(saveFriend(client, 'owner', row, fields))
  await assert.rejects(deleteFriend(client, 'owner', row.id))
  await deleteFriend(client, 'owner', 42)
  assert.equal(requests.length, 3)
})

test('saving a local friend retains draft details and remaps group references', async () => {
  const requests = []
  const draft = { id: 42, notes: 'draft', dates: [{ id: 7 }], isFavorite: true }
  const saved = await saveFriend(mockClient(requests), 'owner', draft, fields)
  assert.equal(requests[0].method, 'POST')
  assert.equal(requests[0].body.is_favorite, true)
  const [updated] = changeFriends([draft], draft.id, saved)
  assert.equal(updated.notes, draft.notes)
  assert.deepEqual(updated.dates, draft.dates)
  assert.equal(updated.id, row.id)
  const groups = changeMemberships([{ memberIds: [1, 42] }], 42, saved)
  assert.deepEqual(groups[0].memberIds, [1, row.id])
  assert.deepEqual(changeMemberships(groups, row.id, null)[0].memberIds, [1])
  assert.deepEqual(changeFriends([updated], row.id, null), [])
})

test('a refreshed server snapshot matches after edits and reordered rows', () => {
  const friend = mapFriend({ ...row, name: 'Before', friend_notes: [{ content: 'saved' }] })
  const self = { id: 1 }
  const updated = changeFriends([self, friend], row.id, mapFriend(row))
  assert.equal(snapshot(updated), snapshot([mapFriend({ ...row, friend_notes: [{ content: 'saved' }] }), self]))
})
