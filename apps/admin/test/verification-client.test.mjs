import assert from 'node:assert/strict'
import test from 'node:test'
import { createVerificationClient, reasonError, VerificationApiError } from '../src/components/verification-client.ts'

test('decision reason validation trims input and counts Unicode code points', () => {
  assert.equal(reasonError(' \n '), 'Enter a decision reason.')
  assert.equal(reasonError('😀'.repeat(500)), '')
  assert.equal(reasonError('😀'.repeat(501)), 'Use at most 500 characters.')
})

test('client encodes filter, cursor and public IDs and submits the current version', async () => {
  const calls = []
  const client = createVerificationClient(async (url, options) => {
    calls.push({ url, options })
    return Response.json({ data: { requestId: 'dev/a' } })
  })
  const signal = new AbortController().signal
  await client.list({ from: '2026-11-20T00:00:00Z', to: '' }, 'cursor.token', signal)
  assert.equal(new URL(calls[0].url, 'http://localhost').searchParams.get('cursor'), 'cursor.token')
  assert.equal(new URL(calls[0].url, 'http://localhost').searchParams.get('submittedFrom'), '2026-11-20T00:00:00.000Z')
  assert.equal(calls[0].options.signal, signal)
  await client.detail('dev/a', signal)
  assert.match(calls[1].url, /\/dev%2Fa$/)
  await client.decide('dev/a', 'reject', '  Synthetic reason  ', '8')
  assert.match(calls[2].url, /\/dev%2Fa\/decision$/)
  assert.equal(calls[2].options.credentials, 'same-origin')
  assert.deepEqual(JSON.parse(calls[2].options.body), {
    decision: 'reject', reason: 'Synthetic reason', expectedVersion: '8',
  })
})

test('client distinguishes session expiry from conflicts and server unavailability', async () => {
  let unauthorized = 0
  for (const status of [401, 409, 503]) {
    const client = createVerificationClient(
      async () => Response.json({ error: { message: 'Unable to proceed' } }, { status }),
      () => { unauthorized++ },
    )
    await assert.rejects(client.decide('dev-a', 'approve', 'Reason', '0'), (error) =>
      error instanceof VerificationApiError && error.status === status && error.message === 'Unable to proceed')
  }
  assert.equal(unauthorized, 1)
})
