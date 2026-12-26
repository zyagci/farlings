import assert from 'node:assert/strict'
import test from 'node:test'
import { authReturnUrl, initialAuthMode, recoveryMatcher, signedInHomeUrl } from '../src/appEntry.js'

const base = 'https://farlings.example'

test('signed-out visitors get the landing page and explicit auth links select the correct mode', () => {
  assert.equal(initialAuthMode(base + '/'), null)
  assert.equal(initialAuthMode(base + '/?utm_source=example#features'), null)
  assert.equal(initialAuthMode(base + '/login'), 'login')
  assert.equal(initialAuthMode(base + '/signup/'), 'signup')
})

test('existing friend and group invite URLs enter the original sign-up flow', () => {
  for (const param of ['friendInvite', 'groupInvite']) {
    assert.equal(initialAuthMode(base + '/?' + param + '=invite'), 'signup')
    assert.equal(initialAuthMode(base + '/login?' + param + '=invite'), 'login')
  }
})

test('Google and Supabase callback URLs still open auth instead of the public page', () => {
  for (const callback of ['?code=example', '?token_hash=example', '#access_token=example', '#error=access_denied']) {
    assert.equal(initialAuthMode(base + '/' + callback), 'login')
  }
})

test('auth returns to the allowed root while preserving invite parameters', () => {
  const entry = base + '/signup?friendInvite=friend&groupInvite=group&utm_source=example#auth'
  assert.equal(authReturnUrl(entry), base + '/?friendInvite=friend&groupInvite=group')
  assert.equal(authReturnUrl(base + '/?friendInvite=friend'), base + '/?friendInvite=friend')
  assert.equal(signedInHomeUrl(base + '/login?groupInvite=group'), base + '/?groupInvite=group')
  assert.equal(signedInHomeUrl(base + '/?groupInvite=group'), null)
})

test('recovery only accepts the matching callback session once', () => {
  const href = base + '/?friendInvite=abc#type=recovery&access_token=example'
  assert.equal(initialAuthMode(href), 'recovery')
  assert.equal(initialAuthMode(base + '/#error=access_denied&error_code=otp_expired'), 'link-error')
  assert.equal(recoveryMatcher(href)({ access_token: 'other' }), false)
  assert.equal(recoveryMatcher(href)(null), false)
  const matches = recoveryMatcher(href)
  assert.equal(matches({ access_token: 'example' }), true)
  assert.equal(matches({ access_token: 'example' }), false)
})
