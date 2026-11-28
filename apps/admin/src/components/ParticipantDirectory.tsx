import { useEffect, useMemo, useState } from 'react'
import { WorkspaceSkeleton, WorkspaceStatus } from './AdminWorkspace'
import AdminAction from './AdminAction'
import {
  createAdminReadClient, participantRoles,
  type DirectoryFilters, type DirectoryPage, type ParticipantDetail, type ParticipantSummary,
} from './admin-read-client'

const emptyFilters: DirectoryFilters = { q: '', role: '', tier: '', status: '' }
const message = (error: unknown) => error instanceof Error ? error.message : 'Participant data is unavailable.'

function RoleBadges({ roles }: { roles: ParticipantSummary['roles'] }) {
  return <span className="participant-role-badges">
    {roles.length ? roles.map((role) => <span className="dashboard-tier-chip" key={role}>{participantRoles[role]}</span>) : 'No roles'}
  </span>
}

export default function ParticipantDirectory({ onUnauthorized, onSaving }: {
  onUnauthorized: () => void
  onSaving: (saving: boolean) => void
}) {
  const client = useMemo(() => createAdminReadClient(onUnauthorized), [onUnauthorized])
  const [draft, setDraft] = useState(emptyFilters)
  const [filters, setFilters] = useState(emptyFilters)
  const [page, setPage] = useState(1)
  const [directory, setDirectory] = useState<DirectoryPage | null>(null)
  const [directoryError, setDirectoryError] = useState('')
  const [accountId, setAccountId] = useState<string | null>(null)
  const [detail, setDetail] = useState<ParticipantDetail | null>(null)
  const [detailError, setDetailError] = useState('')
  const [detailRevision, setDetailRevision] = useState(0)
  const [listRevision, setListRevision] = useState(0)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [conflict, setConflict] = useState(false)

  useEffect(() => {
    const abort = new AbortController()
    client.list(filters, page, abort.signal).then(
      (data) => { if (!abort.signal.aborted) setDirectory(data) },
      (error) => { if (!abort.signal.aborted) setDirectoryError(message(error)) },
    )
    return () => abort.abort()
  }, [client, filters, listRevision, page])

  useEffect(() => {
    if (!accountId) return
    const abort = new AbortController()
    client.details(accountId, abort.signal).then(
      (data) => { if (!abort.signal.aborted) setDetail(data) },
      (error) => { if (!abort.signal.aborted) setDetailError(message(error)) },
    )
    return () => abort.abort()
  }, [accountId, client, detailRevision])

  function changePage(next: number) {
    setDirectory(null)
    setDirectoryError('')
    setAccountId(null)
    setDetail(null)
    setDetailError('')
    setPage(next)
  }

  return <>
    {notice && <p className="workspace-alert" role="status">{notice}</p>}
    {conflict && <p className="workspace-alert workspace-alert-error" role="alert">The account changed. Review the current details before trying again.</p>}
    <form className="verification-filters" onSubmit={(event) => {
      event.preventDefault()
      changePage(1)
      setFilters({ ...draft })
    }}>
      <label>Display name<input type="search" value={draft.q} onChange={(event) => setDraft({ ...draft, q: event.target.value })} /></label>
      <label>Role<select value={draft.role} onChange={(event) => setDraft({ ...draft, role: event.target.value })}>
        <option value="">All roles</option>
        {Object.entries(participantRoles).map(([role, title]) => <option key={role} value={role}>{title}</option>)}
      </select></label>
      <label>Verification tier<select value={draft.tier} onChange={(event) => setDraft({ ...draft, tier: event.target.value })}>
        <option value="">All tiers</option>
        {[0, 1, 2].map((tier) => <option key={tier} value={tier}>Tier {tier}</option>)}
      </select></label>
      <label>Account status<select value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value })}>
        <option value="">All statuses</option><option value="active">Active</option><option value="suspended">Suspended</option>
      </select></label>
      <button className="workspace-button workspace-button-primary" type="submit" disabled={saving}>Apply filters</button>
    </form>
    <div className="dashboard-queue-layout">
      <section className="dashboard-panel verification-panel" aria-label="Participant directory" aria-busy={!directory && !directoryError}>
        <h2 className="workspace-panel-title">Participants</h2>
        {directoryError ? <p className="workspace-alert workspace-alert-error" role="alert">{directoryError} <button className="workspace-button" type="button" onClick={() => {
          setDirectoryError('')
          setListRevision((value) => value + 1)
        }}>Retry</button></p> : !directory ? <WorkspaceSkeleton label="Loading participants" lines={5} /> :
          directory.items.length === 0 ? <p className="workspace-empty" role="status">No participants match these filters.</p> : (
            <div className="workspace-table-wrap" tabIndex={0} role="region" aria-label="Participant results">
              <table className="workspace-table">
                <thead><tr><th scope="col">Participant</th><th scope="col">Roles</th><th scope="col">Tier</th><th scope="col">Status</th></tr></thead>
                <tbody>
              {directory.items.map((record) => (
                <tr key={record.accountId} data-selected={record.accountId === accountId}>
                  <td><button type="button" className="workspace-record-link" disabled={saving}
                    aria-current={record.accountId === accountId ? 'true' : undefined}
                    onClick={() => {
                      if (record.accountId === accountId) return
                      setDetail(null)
                      setDetailError('')
                      setNotice('')
                      setConflict(false)
                      setAccountId(record.accountId)
                    }}>
                    {record.displayName ?? record.accountId}
                  </button></td>
                  <td><RoleBadges roles={record.roles} /></td>
                  <td>Tier {record.verificationTier}</td>
                  <td><WorkspaceStatus status={record.status} /></td>
                </tr>
              ))}
                </tbody>
              </table>
            </div>
          )}
        <nav className="verification-actions" aria-label="Participant directory pages">
          <button className="workspace-button" type="button" disabled={saving || page === 1} onClick={() => changePage(page - 1)}>Previous</button>
          <span role="status">Page {page}</span>
          <button className="workspace-button" type="button" disabled={saving || !directory?.hasNext} onClick={() => changePage(page + 1)}>Next</button>
        </nav>
      </section>
      <section className="dashboard-panel verification-panel" aria-label="Participant details">
        <h2 className="workspace-panel-title">Participant details</h2>
        {detailError ? <p className="workspace-alert workspace-alert-error" role="alert">{detailError} <button className="workspace-button" type="button" onClick={() => {
          setDetailError('')
          setDetailRevision((value) => value + 1)
        }}>Retry</button></p> : detail ? (
          <><dl className="dashboard-detail-list">
            <div><dt>Account ID</dt><dd>{detail.accountId}</dd></div>
            <div><dt>Display name</dt><dd>{detail.displayName ?? 'Unavailable'}</dd></div>
            <div><dt>Roles</dt><dd><RoleBadges roles={detail.roles} /></dd></div>
            <div><dt>Account status</dt><dd><WorkspaceStatus status={detail.status} /></dd></div>
            <div><dt>Verification tier</dt><dd>Tier {detail.verificationTier}</dd></div>
            <div><dt>Registered</dt><dd>{new Date(detail.createdAt).toLocaleString()}</dd></div>
            <div><dt>Email</dt><dd>{detail.emailVerified ? 'Verified' : 'Not verified'}</dd></div>
            <div><dt>Phone</dt><dd>{detail.phoneVerified ? 'Verified' : 'Not verified'}</dd></div>
          </dl>
          {detail.version !== undefined && <div className="verification-actions">
            <AdminAction key={detail.accountId + ':' + detail.status}
              label={detail.status === 'active' ? 'Suspend account' : 'Restore account'}
              consequence={detail.status === 'active'
                ? 'Suspend this synthetic participant and revoke their existing development sessions.'
                : 'Allow this synthetic participant to sign in again. Previous sessions remain revoked.'}
              onSaving={(value) => { setSaving(value); onSaving(value) }}
              onConflict={() => {
                setConflict(true)
                setDetail(null)
                setDetailRevision((value) => value + 1)
                setListRevision((value) => value + 1)
              }}
              act={async (reason) => {
                const update = await client.accountAction(detail.accountId,
                  detail.status === 'active' ? 'suspension' : 'restoration', reason, detail.version!)
                setDetail({ ...detail, ...update })
                setConflict(false)
                setNotice('Account ' + update.status + '.')
                setListRevision((value) => value + 1)
              }} />
          </div>}
          </>
        ) : accountId ? <WorkspaceSkeleton label="Loading participant details" /> :
          <p className="workspace-empty" role="status">Select a participant to view details.</p>}
      </section>
    </div>
  </>
}
