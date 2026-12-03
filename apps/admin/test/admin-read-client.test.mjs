import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createAdminReadClient, formatWaitingTime, participantRoles } from '../src/components/admin-read-client.ts'

test('directory client encodes combined filters, page and public IDs', async () => {
  const calls = []
  const client = createAdminReadClient(() => {}, async (path, options) => {
    calls.push({ path, options })
    return Response.json({ data: { items: [], page: 2, hasNext: false } })
  })
  const signal = new AbortController().signal
  await client.list({ q: ' a & b ', role: 'professional', tier: '0', status: '' }, 2, signal)
  const { pathname, searchParams } = new URL(calls[0].path, 'http://127.0.0.1')
  assert.equal(pathname, '/api/dev/admin/users')
  assert.deepEqual(Object.fromEntries(searchParams), { page: '2', limit: '5', q: 'a & b', role: 'professional', tier: '0' })
  await client.details('id/a', signal)
  assert.equal(calls[1].path, '/api/dev/admin/users/id%2Fa')
  assert.equal(calls[1].options.credentials, 'same-origin')
  assert.equal(calls[1].options.signal, signal)
  assert.equal(participantRoles.professional, 'Skilled Professional')
})

test('Overview preserves zero and null and reports session loss separately', async () => {
  const snapshot = { pendingVerifications: 0, newParticipants: null, oldestPendingSeconds: null }
  let expired = 0
  let status = 200
  const client = createAdminReadClient(() => { expired++ }, async () =>
    Response.json(status === 200 ? { data: snapshot } : { error: { message: 'Unavailable' } }, { status }),
  )
  const signal = new AbortController().signal
  assert.deepEqual(await client.overview(signal), snapshot)
  for (const failure of [503, 401]) {
    status = failure
    await assert.rejects(client.overview(signal), /Unavailable/)
  }
  assert.equal(expired, 1)
  assert.equal(formatWaitingTime(null), null)
  assert.equal(formatWaitingTime(0), 'Less than a minute')
  assert.equal(formatWaitingTime(3900), '1h 5m')
})

test('operations client sends versioned actions, bounded recent activity and explicit decision dates', async () => {
  const calls = []
  const client = createAdminReadClient(() => {}, async (path, options) => {
    calls.push({ path, options })
    return Response.json({ data: {} })
  })
  const signal = new AbortController().signal
  await client.accountAction('account/one', 'suspension', 'Fixture reason', '3')
  await client.moderate('business/one', 'restore', 'Fixture reason', '2')
  await client.audit({ event: 'AD-EVT-012', q: '' }, 1, 5, signal)
  await client.additional({ from: '2026-11-28', to: '2026-11-29' }, signal)

  assert.equal(calls[0].path, '/api/dev/admin/users/account%2Fone/suspension')
  assert.equal(calls[0].options.method, 'POST')
  assert.deepEqual(JSON.parse(calls[0].options.body), { reason: 'Fixture reason', expectedVersion: '3' })
  assert.equal(calls[1].path, '/api/dev/admin/businesses/business%2Fone/moderation-actions')
  assert.deepEqual(JSON.parse(calls[1].options.body), { action: 'restore', reason: 'Fixture reason', expectedVersion: '2' })
  assert.equal(calls[2].path, '/api/dev/admin/audit?page=1&limit=5&event=AD-EVT-012')
  assert.equal(calls[3].path, '/api/dev/admin/overview/additional?from=2026-11-28&to=2026-11-29')
})
