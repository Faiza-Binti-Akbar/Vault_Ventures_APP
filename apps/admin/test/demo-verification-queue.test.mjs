import assert from 'node:assert/strict'
import test from 'node:test'
import { getDemoQueuePage } from '../src/components/demo-verification-queue.ts'

const requests = [
  { id: 'DEMO-3', applicant: 'Applicant C', role: 'Investor', tier: 'Tier 1', submittedOrder: 3 },
  { id: 'DEMO-1', applicant: 'Applicant A', role: 'Founder', tier: 'Tier 1', submittedOrder: 1 },
  { id: 'DEMO-2', applicant: 'Applicant B', role: 'Investor', tier: 'Tier 1', submittedOrder: 2 },
]

test('demo queue pages oldest first without mutating the fixtures', () => {
  const first = getDemoQueuePage(requests, '', 1, 'DEMO-2')
  const second = getDemoQueuePage(requests, '', 2, 'DEMO-2')
  assert.deepEqual(first.entries.map(({ id }) => id), ['DEMO-1', 'DEMO-2'])
  assert.equal(first.selectedRequest.id, 'DEMO-2')
  assert.equal(first.pageCount, 2)
  assert.deepEqual(second.entries.map(({ id }) => id), ['DEMO-3'])
  assert.equal(second.selectedRequest.id, 'DEMO-3')
  assert.equal(requests[0].id, 'DEMO-3')
})

test('filtering hides details for requests outside the visible results', () => {
  const filtered = getDemoQueuePage(requests, '  FOUNDER ', 2, 'DEMO-3')
  assert.equal(filtered.matchCount, 1)
  assert.equal(filtered.currentPage, 1)
  assert.equal(filtered.selectedRequest.id, 'DEMO-1')

  const empty = getDemoQueuePage(requests, 'no matches', 1, 'DEMO-1')
  assert.deepEqual(empty.entries, [])
  assert.equal(empty.selectedRequest, undefined)
})
