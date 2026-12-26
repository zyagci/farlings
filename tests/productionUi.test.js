import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

let server
before(async () => {
  server = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    appType: 'custom',
    plugins: [{
      name: 'offline-ui-tests',
      enforce: 'pre',
      resolveId(id) {
        if (id === './supabaseClient') return 'virtual:offline-client'
      },
      load(id) {
        if (id === 'virtual:offline-client') return 'export const supabase = null'
      },
    }],
  })
})
after(async () => server?.close())

async function render(name, props = {}) {
  const component = await server.ssrLoadModule('/src/' + name + '.jsx')
  return renderToStaticMarkup(createElement(component.default, props))
}

test('landing has two signup actions, a single login and a read-only group example', async () => {
  const page = await render('LandingPage')
  assert.match(page, /data-theme="dark"/)
  assert.equal(page.match(/href="\/signup">start here/g)?.length, 2)
  assert.equal(page.match(/href="\/login"/g)?.length, 1)
  const group = page.split('aria-label="Example group"')[1].split('</section>')[0]
  assert.equal(group.match(/<time /g)?.length, 3)
  assert.doesNotMatch(group, /<button/)
})

test('auth keeps a route home and defers profile fields until confirmation', async () => {
  for (const initialMode of ['login', 'signup']) {
    const page = await render('Auth', { initialMode })
    assert.match(page, /data-theme="dark"/)
    assert.match(page, /href="\/">← Home/)
    assert.match(page, /Continue with Google/)
    assert.doesNotMatch(page, /Choose a username/)
    if (initialMode === 'signup') assert.match(page, /Send confirmation email/)
    else assert.match(page, /Forgot my password/)
    assert.doesNotMatch(page, /Resend verification email/)
  }
  const user = { user_metadata: {} }
  assert.match(await render('LocationSetup', { user }), /data-theme="dark"/)
  assert.doesNotMatch(await render('LocationSetup', { user, editing: true }), /data-theme="dark"/)
})

test('desktop navigation exposes the current page and the correct sidebar action', async () => {
  for (const collapsed of [true, false]) {
    const page = await render('DashboardNavigation', { page: 'friends', collapsed })
    assert.ok(page.includes(collapsed ? 'Expand sidebar' : 'Collapse sidebar'))
    assert.match(page, /aria-current="page" data-label="Friends"/)
    assert.match(page, /aria-label="Open navigation"/)
  }
})

test('planner starts with one selection action and provides a way to add a first friend', async () => {
  const props = { groups: [], friends: [], ownTimezone: 'Europe/Istanbul', timeFormat: '12' }
  assert.match(await render('MeetingPlanner', props), /Add a friend/)
  const page = await render('MeetingPlanner', {
    ...props, friends: [{ id: 'one', name: 'Ada', timezone: null }],
    groups: [{ id: 'group', name: 'Classmates', memberIds: ['one'] }],
  })
  assert.match(page, /Classmates/)
  assert.match(page, /Ada/)
  assert.equal(page.match(/>Select all</g)?.length, 1)
  assert.doesNotMatch(page, />Done<|>Deselect all</)
  assert.match(page, /disabled="">Plan a call/)
  assert.match(page, /11:45 PM/)
})

test('only verified recovery renders the new password fields', async () => {
  const request = await render('Auth', { initialMode: 'forgot' })
  assert.match(request, /Send reset link/)
  assert.doesNotMatch(request, /type="password"/)
  const expired = await render('Auth', { initialMode: 'link-error' })
  assert.match(expired, /Request a password reset/)
  assert.doesNotMatch(expired, /type="password"/)
  const reset = await render('PasswordRecovery', { user: { email: 'user@example.com' } })
  assert.equal(reset.match(/type="password"/g)?.length, 2)
  assert.match(reset, /Update password/)
})
