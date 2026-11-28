import assert from 'node:assert/strict'
import test from 'node:test'
import {
  AdminAuthError,
  createDevelopmentAdminAuthClient,
  developmentAuthMessage,
} from '../src/components/development-admin-auth-client.ts'

test('development auth uses the isolated namespace and same-origin cookies', async () => {
  const calls = []
  const client = createDevelopmentAdminAuthClient(async (url, options) => {
    calls.push({ url, options })
    return Response.json({ data: { stage: 'mfa' } })
  })
  assert.equal((await client.login('admin@example.test', 'synthetic-password')).stage, 'mfa')
  await client.verify('012345')
  await client.recover('synthetic-code')
  await client.session()
  await client.logout()

  assert.deepEqual(calls.map(({ url }) => url), [
    '/api/dev/admin-auth/login',
    '/api/dev/admin-auth/mfa/verify',
    '/api/dev/admin-auth/recovery/consume',
    '/api/dev/admin-auth/session',
    '/api/dev/admin-auth/logout',
  ])
  assert.ok(calls.every(({ options }) => options.credentials === 'same-origin' && options.cache === 'no-store'))
  assert.deepEqual(JSON.parse(calls[1].options.body), { totpCode: '012345' })
  assert.equal(calls[3].options.body, undefined)
})

test('expired sessions and unavailable services are distinguishable', async () => {
  for (const status of [401, 503]) {
    const client = createDevelopmentAdminAuthClient(async () => Response.json(
      { error: { message: 'Synthetic failure' } }, { status },
    ))
    await assert.rejects(client.session(), (error) => error instanceof AdminAuthError && error.status === status)
  }
})

test('development login explains credential, MFA and proxy failures separately', async () => {
  const failure = new AdminAuthError(401, 'Authentication could not be completed')
  assert.match(developmentAuthMessage(failure, 'login'), /local development credentials file/)
  assert.match(developmentAuthMessage(failure, 'mfa'), /fresh code/)
  assert.match(developmentAuthMessage(failure, 'recovery'), /recovery code/)
  assert.match(developmentAuthMessage(new AdminAuthError(403, 'Forbidden'), 'login'), /127\.0\.0\.1:5173/)
  assert.match(developmentAuthMessage(new AdminAuthError(429, 'Limited'), 'login'), /Too many attempts/)
  const unreachable = createDevelopmentAdminAuthClient(async () => { throw new TypeError('Failed to fetch') })
  await assert.rejects(unreachable.session(), (error) =>
    error instanceof AdminAuthError && error.status === 503 && /development servers/.test(developmentAuthMessage(error, 'login')))
})
