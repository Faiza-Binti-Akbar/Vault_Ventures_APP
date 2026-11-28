import { useEffect, useMemo, useState } from 'react'
import { WorkspaceSkeleton } from './AdminWorkspace'
import { createAdminReadClient, participantRoles, type AdditionalOverview } from './admin-read-client'

function initialRange() {
  const now = new Date()
  now.setUTCHours(0, 0, 0, 0)
  const day = 86400000
  const date = (offset: number) => new Date(now.getTime() + day * offset).toISOString().slice(0, 10)
  return { from: date(-6), to: date(1) }
}

export default function AdditionalOverviewMetrics({ onUnauthorized }: { onUnauthorized: () => void }) {
  const client = useMemo(() => createAdminReadClient(onUnauthorized), [onUnauthorized])
  const [draft, setDraft] = useState(initialRange)
  const [dates, setDates] = useState(draft)
  const [metrics, setMetrics] = useState<AdditionalOverview | null>(null)
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    const abort = new AbortController()
    client.additional(dates, abort.signal).then(
      (snapshot) => { if (!abort.signal.aborted) setMetrics(snapshot) },
      (failure) => { if (!abort.signal.aborted) setError(failure instanceof Error ? failure.message : 'Metrics unavailable.') },
    )
    return () => abort.abort()
  }, [client, dates, revision])

  const accounts = metrics && [
    ['Registered participants', metrics.totalParticipants], ['Active accounts', metrics.accountCounts.active],
    ['Suspended accounts', metrics.accountCounts.suspended],
    ...Object.entries(metrics.roles).map(([role, count]) =>
      [participantRoles[role as keyof typeof participantRoles], count]),
  ]

  return <section className="dashboard-panel verification-panel workspace-section" aria-label="Participant and verification counts">
    <h2 className="workspace-panel-title">Participant and verification counts</h2>
    <form className="verification-filters" onSubmit={(event) => {
      event.preventDefault()
      setError(''); setMetrics(null); setDates({ ...draft })
    }}>
      <label>Decisions from (UTC)<input type="date" required value={draft.from} onChange={(event) => setDraft({ ...draft, from: event.target.value })} /></label>
      <label>Decisions before (UTC)<input type="date" required value={draft.to} onChange={(event) => setDraft({ ...draft, to: event.target.value })} /></label>
      <button className="workspace-button workspace-button-primary" type="submit">Apply date range</button>
    </form>
    {error ? <p className="workspace-alert workspace-alert-error" role="alert">{error}
      <button className="workspace-button" type="button" onClick={() => { setError(''); setRevision((n) => n + 1) }}>Retry</button></p> :
      !metrics ? <WorkspaceSkeleton label="Loading additional metrics" /> : <>
        <p>Decision dates (UTC): {dates.from} to before {dates.to}.</p>
        <dl className="dashboard-metrics-grid workspace-counts">
          {[...(accounts ?? []), ['Approved verifications', metrics.verification.approved],
            ['Rejected verifications', metrics.verification.rejected]].map(([label, value]) => (
            <div className="dashboard-metric-card" key={label}><dt>{label}</dt><dd className="dashboard-metric-value">{value}</dd></div>
          ))}
        </dl>
      </>}
  </section>
}
