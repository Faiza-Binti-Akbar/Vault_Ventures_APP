import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  createVerificationClient, decisions, reasonError, VerificationApiError,
  type Decision, type VerificationDetail, type VerificationSummary,
} from './verification-client'

const noDates = { from: '', to: '' }
const displayStatus = (status: string) => status.replaceAll('_', ' ')
const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'Verification request failed.'

function VerificationDecision({ client, detail, onSuccess, onConflict, onSaving }: {
  client: ReturnType<typeof createVerificationClient>
  detail: VerificationDetail
  onSuccess: (detail: VerificationDetail) => void
  onConflict: () => void
  onSaving: (saving: boolean) => void
}) {
  const [decision, setDecision] = useState<Decision>('approve')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const validationError = reasonError(reason)
    setError(validationError)
    if (validationError) return
    const choice = decisions.find(([value]) => value === decision)
    if (!choice || !window.confirm(choice[2] + ' Confirm this decision?')) return
    setSaving(true)
    onSaving(true)
    try {
      onSuccess(await client.decide(detail.requestId, decision, reason, detail.version))
    } catch (failure) {
      if (failure instanceof VerificationApiError && failure.status === 409) onConflict()
      else setError(errorMessage(failure))
    } finally {
      setSaving(false)
      onSaving(false)
    }
  }

  return (
    <form className="verification-form" onSubmit={submit}>
      <label>Decision
        <select disabled={saving} value={decision} onChange={(event) => setDecision(event.target.value as Decision)}>
          {decisions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label>Reason (visible to the applicant)
        <textarea disabled={saving} value={reason} onChange={(event) => setReason(event.target.value)} required rows={4} />
      </label>
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={saving}>{saving ? 'Submitting...' : 'Review decision'}</button>
    </form>
  )
}

export default function VerificationWorkflow({ onExit, onSessionExpired, onManageRecoveryCodes }: {
  onExit: () => void
  onSessionExpired: () => void
  onManageRecoveryCodes: () => void
}) {
  const client = useMemo(() => createVerificationClient(fetch, onSessionExpired), [onSessionExpired])
  const [draft, setDraft] = useState(noDates)
  const [filters, setFilters] = useState(noDates)
  const [cursors, setCursors] = useState<(string | null)[]>([null])
  const [entries, setEntries] = useState<{ items: VerificationSummary[]; nextCursor: string | null } | null>(null)
  const [requestId, setRequestId] = useState<string | null>(null)
  const [detail, setDetail] = useState<VerificationDetail | null>(null)
  const [listError, setListError] = useState('')
  const [detailError, setDetailError] = useState('')
  const [notice, setNotice] = useState('')
  const [conflict, setConflict] = useState('')
  const [revision, setRevision] = useState(0)
  const [saving, setSaving] = useState(false)
  const cursor = cursors.at(-1) ?? null

  useEffect(() => {
    const abort = new AbortController()
    client.list(filters, cursor, abort.signal).then(
      (page) => { if (!abort.signal.aborted) setEntries(page) },
      (error) => { if (!abort.signal.aborted) setListError(errorMessage(error)) },
    )
    return () => abort.abort()
  }, [client, filters, cursor, revision])

  useEffect(() => {
    if (!requestId) return
    const abort = new AbortController()
    client.detail(requestId, abort.signal).then(
      (record) => { if (!abort.signal.aborted) setDetail(record) },
      (error) => { if (!abort.signal.aborted) setDetailError(errorMessage(error)) },
    )
    return () => abort.abort()
  }, [client, requestId, revision])

  function changePage(stack: (string | null)[]) {
    setEntries(null)
    setListError('')
    setCursors(stack)
    setDetail(null)
    setDetailError('')
    setConflict('')
    setRequestId(null)
  }

  function refresh() {
    setEntries(null)
    setListError('')
    setDetailError('')
    setRevision((value) => value + 1)
  }

  return (
    <main className="verification-workflow">
      <header>
        <div><h1>Verification Queue</h1><p>Synthetic development data</p></div>
        <div className="verification-actions">
          <button type="button" disabled={saving} onClick={onManageRecoveryCodes}>Manage recovery codes</button>
          <button type="button" disabled={saving} onClick={onExit}>Sign out</button>
        </div>
      </header>
      <form className="verification-filters" onSubmit={(event) => {
        event.preventDefault()
        changePage([null])
        setFilters({ ...draft })
      }}>
        <label>Submitted from (local time)<input type="datetime-local" value={draft.from} onChange={(event) => setDraft({ ...draft, from: event.target.value })} /></label>
        <label>Submitted before (local time)<input type="datetime-local" value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value })} /></label>
        <button type="submit" disabled={saving}>Apply filters</button>
      </form>
      {notice && <p role="status">{notice}</p>}
      {conflict && <p role="alert">{conflict}</p>}
      <div className="dashboard-queue-layout">
        <section className="dashboard-panel verification-panel" aria-label="Pending requests" aria-busy={!entries && !listError}>
          <h2>Pending requests</h2>
          {listError ? <p role="alert">{listError} <button type="button" onClick={refresh}>Retry</button></p> : !entries ? (
            <p role="status">Loading requests...</p>
          ) : entries.items.length === 0 ? <p role="status">No pending requests match these filters.</p> : (
            <ul className="verification-requests">
              {entries.items.map((item) => (
                <li key={item.requestId}>
                  <button type="button" disabled={saving} aria-current={item.requestId === requestId ? 'true' : undefined} onClick={() => {
                    if (requestId === item.requestId && !detailError) return
                    if (requestId === item.requestId) refresh()
                    setDetail(null)
                    setDetailError('')
                    setConflict('')
                    setNotice('')
                    setRequestId(item.requestId)
                  }}>
                    {item.applicantDisplayName ?? item.requestId}
                    {' · '}{new Date(item.submittedAt).toLocaleString()}
                    {item.applicantSuspended && ' · Suspended'}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <nav className="verification-actions" aria-label="Verification pages">
            <button type="button" disabled={saving || cursors.length < 2 || !entries && !listError} onClick={() => changePage(cursors.slice(0, -1))}>Previous</button>
            <button type="button" disabled={saving || !entries?.nextCursor} onClick={() => {
              if (entries?.nextCursor) changePage([...cursors, entries.nextCursor])
            }}>Next</button>
          </nav>
        </section>
        <section className="dashboard-panel verification-panel" aria-label="Request details">
          <h2>Request details</h2>
          {detailError ? <p role="alert">{detailError} <button type="button" onClick={refresh}>Retry</button></p> : detail ? (
            <>
              <dl className="dashboard-detail-list">
                <div><dt>Request</dt><dd>{detail.requestId}</dd></div>
                <div><dt>Applicant</dt><dd>{detail.applicantDisplayName ?? 'Unavailable'}</dd></div>
                <div><dt>Requested tier</dt><dd>{detail.requestedTier}</dd></div>
                <div><dt>Status</dt><dd>{displayStatus(detail.status)}</dd></div>
                <div><dt>Submitted</dt><dd>{new Date(detail.submittedAt).toLocaleString()}</dd></div>
                <div><dt>Applicant notes</dt><dd>{detail.applicantNotes ?? 'None'}</dd></div>
                {detail.decisionReason && <div><dt>Decision reason</dt><dd>{detail.decisionReason}</dd></div>}
                {detail.decidedAt && <div><dt>Decided</dt><dd>{new Date(detail.decidedAt).toLocaleString()}</dd></div>}
              </dl>
              {detail.applicantSuspended ? <p>Decisions are unavailable for suspended applicants.</p> : detail.status === 'pending' && (
                <VerificationDecision key={detail.requestId + ':' + detail.version} client={client} detail={detail}
                  onSaving={setSaving}
                  onSuccess={(record) => {
                    setDetail(record)
                    setNotice('Decision saved for ' + record.requestId + '.')
                    refresh()
                  }}
                  onConflict={() => {
                    setConflict('The request changed or is no longer eligible. Details were refreshed.')
                    setDetail(null)
                    refresh()
                  }}
                />
              )}
            </>
          ) : <p role="status">{requestId ? 'Loading request details...' : 'Select a request to review.'}</p>}
        </section>
      </div>
    </main>
  )
}
