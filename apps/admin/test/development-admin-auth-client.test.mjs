import assert from 'node:assert/strict'
import test from 'node:test'
import {
  AdminAuthError,
  createDevelopmentAdminAuthClient,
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
