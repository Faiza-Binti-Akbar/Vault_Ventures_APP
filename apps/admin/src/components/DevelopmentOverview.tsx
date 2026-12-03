import { useEffect, useMemo, useState } from 'react'
import { createAdminReadClient, formatWaitingTime, type OverviewSnapshot } from './admin-read-client'
import { OverviewMetricCards } from './OverviewMetricCards'
import { WorkspaceSkeleton } from './AdminWorkspace'

const unavailable = { pendingVerifications: null, newParticipants: null, oldestPending: null }

export default function DevelopmentOverview({ onUnauthorized }: { onUnauthorized: () => void }) {
  const client = useMemo(() => createAdminReadClient(onUnauthorized), [onUnauthorized])
  const [snapshot, setSnapshot] = useState<OverviewSnapshot | null>(null)
  const [error, setError] = useState(false)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    const abort = new AbortController()
    client.overview(abort.signal).then(
      (data) => { if (!abort.signal.aborted) setSnapshot(data) },
      () => { if (!abort.signal.aborted) setError(true) },
    )
    return () => abort.abort()
  }, [client, revision])

  if (!snapshot && !error) return <WorkspaceSkeleton label="Loading dashboard metrics" />
  const partial = snapshot && (snapshot.pendingVerifications === null || snapshot.newParticipants === null ||
    (snapshot.pendingVerifications > 0 && snapshot.oldestPendingSeconds === null))

  return <>
    {(error || partial) && (
      <p className="workspace-alert workspace-alert-error" role="alert">
        {error ? 'Dashboard metrics could not be loaded. ' : 'Some dashboard metrics are unavailable. '}
        <button className="workspace-button" type="button" onClick={() => {
          setError(false)
          setSnapshot(null)
          setRevision((value) => value + 1)
        }}>Retry</button>
      </p>
    )}
    <OverviewMetricCards metrics={snapshot ? {
      pendingVerifications: snapshot.pendingVerifications,
      newParticipants: snapshot.newParticipants,
      oldestPending: formatWaitingTime(snapshot.oldestPendingSeconds),
    } : unavailable} />
  </>
}
