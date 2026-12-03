import { useEffect, useMemo, useState } from 'react'
import { WorkspaceSkeleton } from './AdminWorkspace'
import { AdminReadError, createAdminReadClient, type AdminPage, type AuditEvent } from './admin-read-client'

const eventNames: Record<string, string> = {
  'AD-EVT-001': 'Admin signed in',
  'AD-EVT-002': 'Admin sign-in failed',
  'AD-EVT-003': 'Admin signed out',
  'AD-EVT-004': 'Participant sessions revoked',
  'AD-EVT-008': 'Verification approved',
  'AD-EVT-009': 'Verification rejected',
  'AD-EVT-010': 'More verification information requested',
  'AD-EVT-011': 'Verification tier changed',
  'AD-EVT-012': 'Account suspended',
  'AD-EVT-013': 'Account restored',
  'AD-EVT-014': 'Business flagged',
  'AD-EVT-015': 'Listing suspended',
  'AD-EVT-016': 'Listing restored',
}
const empty = { q: '', event: '', targetType: '', from: '', to: '' }

export default function AuditLogPage({ onUnauthorized, recent = false }: {
  onUnauthorized: () => void
  recent?: boolean
}) {
  const client = useMemo(() => createAdminReadClient(onUnauthorized), [onUnauthorized])
  const [draft, setDraft] = useState(empty)
  const [filters, setFilters] = useState(empty)
  const [page, setPage] = useState(1)
  const [result, setResult] = useState<AdminPage<AuditEvent> | null>(null)
  const [error, setError] = useState('')
  const [denied, setDenied] = useState(false)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    const abort = new AbortController()
    client.audit(filters, page, recent ? 5 : 10, abort.signal).then(
      (data) => { if (!abort.signal.aborted) setResult(data) },
      (failure) => {
        if (abort.signal.aborted) return
        if (failure instanceof AdminReadError && failure.status === 403) setDenied(true)
        setError(failure instanceof Error ? failure.message : 'Audit events could not be loaded.')
      },
    )
    return () => abort.abort()
  }, [client, filters, page, recent, revision])

  function changePage(next: number) {
    setPage(next)
    setResult(null)
    setError('')
  }

  if (recent && denied) return null

  return <section className="dashboard-panel verification-panel workspace-section" aria-label={recent ? 'Recent activity' : 'Audit entries'}>
    <h2 className="workspace-panel-title">{recent ? 'Recent activity' : 'Audit entries'}</h2>
    {!recent && <form className="verification-filters" onSubmit={(event) => {
      event.preventDefault()
      changePage(1)
      setFilters({ ...draft })
    }}>
      <label>Search<input type="search" value={draft.q} onChange={(event) => setDraft({ ...draft, q: event.target.value })} /></label>
      <label>Event<select value={draft.event} onChange={(event) => setDraft({ ...draft, event: event.target.value })}>
        <option value="">All events</option>
        {Object.entries(eventNames).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select></label>
      <label>Target type<select value={draft.targetType} onChange={(event) => setDraft({ ...draft, targetType: event.target.value })}>
        <option value="">All targets</option><option value="admin">Admin</option><option value="participant">Participant</option>
        <option value="business">Business</option><option value="verification">Verification</option>
      </select></label>
      <label>From (UTC)<input type="date" value={draft.from} onChange={(event) => setDraft({ ...draft, from: event.target.value })} /></label>
      <label>Before (UTC)<input type="date" value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value })} /></label>
      <button className="workspace-button workspace-button-primary" type="submit">Apply filters</button>
    </form>}
    {error ? <p className="workspace-alert workspace-alert-error" role="alert">{error}
      {!denied && <button className="workspace-button" type="button" onClick={() => {
        setError(''); setRevision((value) => value + 1)
      }}>Retry</button>}</p> :
      !result ? <WorkspaceSkeleton label="Loading audit entries" /> :
      !result.items.length ? <p className="workspace-empty">No audit events to display.</p> :
      <div className="workspace-table-wrap" tabIndex={0} role="region" aria-label="Audit results">
        <table className="workspace-table">
          <thead><tr><th scope="col">Event</th><th scope="col">Target</th><th scope="col">Actor</th><th scope="col">Time</th><th scope="col">Status change</th></tr></thead>
          <tbody>{result.items.map((event, index) => (
            <tr key={event.occurredAt + ':' + event.targetId + ':' + index}>
              <td>{eventNames[event.event] ?? event.event}</td>
              <td>{event.targetType}{event.targetId && ' · ' + event.targetId}</td><td>{event.actor ?? 'Unknown'}</td>
              <td>{new Date(event.occurredAt).toLocaleString()}</td>
              <td>{event.fromStatus && event.toStatus && event.fromStatus !== event.toStatus
                ? event.fromStatus.replaceAll('_', ' ') + ' → ' + event.toStatus.replaceAll('_', ' ') : '—'}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>}
    {!recent && <nav className="verification-actions" aria-label="Audit pages">
      <button className="workspace-button" type="button" disabled={page === 1} onClick={() => changePage(page - 1)}>Previous</button>
      <span>Page {page}</span>
      <button className="workspace-button" type="button" disabled={!result?.hasNext} onClick={() => changePage(page + 1)}>Next</button>
    </nav>}
  </section>
}
