import { useEffect, useMemo, useState } from 'react'
import { WorkspaceSkeleton, WorkspaceStatus } from './AdminWorkspace'
import AdminAction from './AdminAction'
import { createAdminReadClient, type AdminPage, type BusinessReview } from './admin-read-client'

type Action = 'flag' | 'suspend' | 'restore'
const message = (error: unknown) => error instanceof Error ? error.message : 'Business data is unavailable.'

export default function BusinessReviewPage({ onUnauthorized, onSaving }: { onUnauthorized: () => void; onSaving: (saving: boolean) => void }) {
  const client = useMemo(() => createAdminReadClient(onUnauthorized), [onUnauthorized])
  const [page, setPage] = useState(1)
  const [list, setList] = useState<AdminPage<BusinessReview> | null>(null)
  const [choice, setChoice] = useState<string | null>(null)
  const [detail, setDetail] = useState<BusinessReview | null>(null)
  const [listError, setListError] = useState('')
  const [detailError, setDetailError] = useState('')
  const [notice, setNotice] = useState('')
  const [conflict, setConflict] = useState(false)
  const [revision, setRevision] = useState(0)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const abort = new AbortController()
    client.businesses(page, abort.signal).then(
      (result) => { if (!abort.signal.aborted) setList(result) },
      (error) => { if (!abort.signal.aborted) setListError(message(error)) },
    )
    return () => abort.abort()
  }, [client, page, revision])

  useEffect(() => {
    if (!choice) return
    const abort = new AbortController()
    client.business(choice, abort.signal).then(
      (result) => { if (!abort.signal.aborted) setDetail(result) },
      (error) => { if (!abort.signal.aborted) setDetailError(message(error)) },
    )
    return () => abort.abort()
  }, [choice, client, revision])

  function refresh() {
    setListError('')
    setDetailError('')
    setRevision((n) => n + 1)
  }

  function changePage(next: number) {
    setChoice(null)
    setDetail(null)
    setDetailError('')
    setList(null)
    setListError('')
    setPage(next)
  }

  async function apply(action: Action, reason: string) {
    if (!detail) return
    const updated = await client.moderate(detail.businessId, action, reason, detail.version)
    setDetail(updated)
    setList((current) => current && ({ ...current, items: current.items.map((entry) => entry.businessId === updated.businessId ? updated : entry) }))
    setConflict(false)
    setNotice('Moderation action saved for ' + updated.name + '.')
  }

  function action(label: string, consequence: string, value: Action) {
    return <AdminAction key={detail?.businessId + ':' + value} label={label} consequence={consequence}
      act={(reason) => apply(value, reason)}
      onSaving={(next) => { setSaving(next); onSaving(next) }}
      onConflict={() => { setConflict(true); setDetail(null); refresh() }} />
  }

  return <>
    {notice && <p className="workspace-alert" role="status">{notice}</p>}
    {conflict && <p className="workspace-alert workspace-alert-error" role="alert">The listing changed. Review the current details before trying again.</p>}
    <div className="dashboard-queue-layout">
      <section className="dashboard-panel verification-panel" aria-label="Stage 1 listings">
        <h2 className="workspace-panel-title">Stage 1 listings</h2>
        {listError ? <p className="workspace-alert workspace-alert-error" role="alert">{listError}
          <button className="workspace-button" type="button" onClick={refresh}>Retry</button></p> :
          !list ? <WorkspaceSkeleton label="Loading businesses" /> :
          list.items.length === 0 ? <p className="workspace-empty">No listings on this page.</p> :
          <ul className="verification-requests">{list.items.map((entry) => (
            <li key={entry.businessId}><button className="workspace-request-button" type="button" disabled={saving}
              aria-current={choice === entry.businessId ? 'true' : undefined} onClick={() => {
                if (choice === entry.businessId) return
                setChoice(entry.businessId); setDetail(null); setDetailError(''); setNotice(''); setConflict(false)
              }}><strong>{entry.name}</strong><WorkspaceStatus status={entry.status} /></button></li>
          ))}</ul>}
        <nav className="verification-actions" aria-label="Business pages">
          <button className="workspace-button" type="button" disabled={saving || page === 1} onClick={() => changePage(page - 1)}>Previous</button>
          <span>Page {page}</span>
          <button className="workspace-button" type="button" disabled={saving || !list?.hasNext} onClick={() => changePage(page + 1)}>Next</button>
        </nav>
      </section>
      <section className="dashboard-panel verification-panel" aria-label="Business details">
        <h2 className="workspace-panel-title">Business details</h2>
        {detailError ? <p className="workspace-alert workspace-alert-error" role="alert">{detailError}
          <button className="workspace-button" type="button" onClick={refresh}>Retry</button></p> :
          detail ? <>
            <dl className="dashboard-detail-list">
              <div><dt>Business</dt><dd>{detail.name}</dd></div>
              <div><dt>Stage 1 teaser</dt><dd>{detail.teaser}</dd></div>
              <div><dt>Listing status</dt><dd><WorkspaceStatus status={detail.status} /></dd></div>
              <div><dt>Flag</dt><dd>{detail.flagged ? 'Flagged' : 'Clear'}</dd></div>
              {detail.lastReason && <div><dt>Latest moderation reason</dt><dd>{detail.lastReason}</dd></div>}
            </dl>
            <div className="verification-actions">
              {!detail.flagged && action('Flag listing', 'Mark this listing for moderation review.', 'flag')}
              {detail.status === 'published'
                ? action('Suspend listing', 'Mark this synthetic listing as suspended.', 'suspend')
                : action('Restore listing', 'Return this synthetic listing to published status.', 'restore')}
            </div>
          </> : choice ? <WorkspaceSkeleton label="Loading listing details" /> : <p className="workspace-empty">Select a listing to review.</p>}
      </section>
    </div>
  </>
}
