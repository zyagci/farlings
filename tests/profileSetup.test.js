import assert from 'node:assert/strict'
import test from 'node:test'
import { createClient } from '@supabase/supabase-js'
import { resendSignupEmail, saveSetupProfile, setupError } from '../src/profileSetup.js'

const fields = { username: 'ada', display_name: 'Ada' }
const id = 'test-user'

for (const [profile, filter] of [
  [{ username: null }, 'is.null'],
  [{ username: id }, 'eq.test-user'],
  [null, null],
]) {
  test(`setup writes the signed-in profile with guard ${filter ?? 'insert'}`, async () => {
    let request
    const client = createClient('https://example.invalid', 'test', {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: {
        fetch: async (url, options) => {
          request = { url: new URL(url), method: options.method, body: JSON.parse(options.body) }
          return Response.json([fields])
        },
      },
    })
    const { data, error } = await saveSetupProfile(client, id, profile, fields)
    assert.equal(error, null)
    assert.deepEqual(data, fields)
    assert.equal(request.method, profile ? 'PATCH' : 'POST')
    assert.equal(request.url.searchParams.get('id'), profile ? 'eq.test-user' : null)
    assert.equal(request.url.searchParams.get('username'), filter)
    assert.deepEqual(request.body, profile ? fields : { id, ...fields })
  })
}

test('profile setup distinguishes database permissions from incomplete metadata updates', () => {
  assert.match(setupError('profile', { code: '42501' }), /permission/)
  assert.match(setupError('finish', {}), /profile was saved/)
  assert.match(setupError('account', { status: 429 }), /Wait/)
})

test('resend requests signup confirmation and keeps the invite redirect without a password', async () => {
  const redirect = 'https://example.invalid/?friendInvite=sample'
  let request
  const client = createClient('https://example.invalid', 'test', {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      fetch: async (url, options) => {
        request = { url: new URL(url), body: JSON.parse(options.body) }
        return Response.json({})
      },
    },
  })
  const { error } = await resendSignupEmail(client, ' ada@example.invalid ', redirect)
  assert.equal(error, null)
  assert.equal(request.url.pathname, '/auth/v1/resend')
  assert.equal(request.url.searchParams.get('redirect_to'), redirect)
  assert.equal(request.body.type, 'signup')
  assert.equal(request.body.email, 'ada@example.invalid')
  assert.ok(!('password' in request.body))
})
