import { useEffect, useState, type ReactNode } from 'react'
import { getDemoQueuePage } from './demo-verification-queue'

type DashboardSection = 'overview' | 'verification-queue'
type PreviewDataState = 'data' | 'loading' | 'empty' | 'error'

type DemoRequest = {
  id: string
  applicant: string
  role: string
  tier: string
  waiting: string
  submittedOrder: number
  note: string
}

const demoRequests: DemoRequest[] = [
  {
    id: 'DEMO-REQ-1048',
    applicant: 'Demo Applicant A',
    role: 'Founder',
    tier: 'Tier 1',
    waiting: '2h 14m',
    submittedOrder: 1,
    note: 'Demo note: identity details submitted for review.',
  },
  {
    id: 'DEMO-REQ-1049',
    applicant: 'Demo Applicant B',
    role: 'Investor',
    tier: 'Tier 1',
    waiting: '1h 06m',
    submittedOrder: 2,
    note: 'Demo note: verification request awaiting review.',
  },
  {
    id: 'DEMO-REQ-1050',
    applicant: 'Demo Applicant C',
    role: 'Skilled Professional',
    tier: 'Tier 1',
    waiting: '24m',
    submittedOrder: 3,
    note: 'Demo note: sample request for presentation only.',
  },
]

type AdminDashboardProps = {
  onExitPreview: () => void
}

type PreviewStatePanelProps = {
  state: PreviewDataState
  emptyTitle: string
  emptyDescription: string
  children: ReactNode
}

function PreviewStatePanel({
  state,
  emptyTitle,
  emptyDescription,
  children,
}: PreviewStatePanelProps) {
  if (state === 'loading') {
    return (
      <div className="dashboard-state-panel" role="status" aria-live="polite" aria-busy="true">
        <span className="dashboard-state-spinner" aria-hidden="true" />
        <div>
          <strong>Loading DEMO presentation</strong>
          <p>Preview state only. No request is being made.</p>
        </div>
      </div>
    )
  }

  if (state === 'empty') {
    return (
      <div className="dashboard-state-panel" role="status">
        <span className="dashboard-state-icon" aria-hidden="true">—</span>
        <div>
          <strong>{emptyTitle}</strong>
          <p>{emptyDescription}</p>
        </div>
      </div>
    )
  }

  if (state === 'error') {
    return (
      <div className="dashboard-state-panel dashboard-state-error" role="alert">
        <span className="dashboard-state-icon" aria-hidden="true">!</span>
        <div>
          <strong>DEMO preview unavailable</strong>
          <p>This is a presentation-only error state. No service was contacted.</p>
        </div>
      </div>
    )
  }

  return <>{children}</>
}

function MetricCard({
  label,
  value,
  detail,
  icon,
}: {
  label: string
  value: string
  detail: string
  icon: string
}) {
  return (
    <article className="dashboard-metric-card">
      <div className="dashboard-metric-top">
        <span className="dashboard-metric-icon" aria-hidden="true">{icon}</span>
        <span className="demo-tag">DEMO</span>
      </div>
      <p className="dashboard-metric-label">{label}</p>
      <p className="dashboard-metric-value">{value}</p>
      <p className="dashboard-metric-detail">{detail}</p>
    </article>
  )
}

function AdminDashboard({ onExitPreview }: AdminDashboardProps) {
  const [section, setSection] = useState<DashboardSection>('overview')
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [dataState, setDataState] = useState<PreviewDataState>('data')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null)

  useEffect(() => {
    if (!mobileNavOpen) return

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileNavOpen(false)
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [mobileNavOpen])

  const { entries, matchCount, pageCount, currentPage, selectedRequest } =
    getDemoQueuePage(demoRequests, search, page, selectedRequestId)

  const changePage = (nextPage: number) => {
    setPage(nextPage)
    setSelectedRequestId(null)
  }

  const navigateTo = (nextSection: DashboardSection) => {
    setSection(nextSection)
    setMobileNavOpen(false)
  }

  return (
    <main className="dashboard-shell">
      <a className="dashboard-skip-link" href="#dashboard-main">Skip to dashboard content</a>
      {mobileNavOpen && (
        <button
          aria-label="Close navigation"
          className="dashboard-scrim"
          onClick={() => setMobileNavOpen(false)}
          type="button"
        />
      )}

      <aside
        aria-label="Admin dashboard navigation"
        className={`dashboard-sidebar${mobileNavOpen ? ' is-open' : ''}`}
        id="admin-dashboard-navigation"
      >
        <a className="dashboard-brand" href="#dashboard-main" aria-label="Vault Ventures Admin preview">
          <span className="dashboard-brand-mark" aria-hidden="true">V</span>
          <span>
            <strong>VAULT VENTURES</strong>
            <small>ADMIN WORKSPACE</small>
          </span>
        </a>

        <div className="dashboard-sidebar-notice">
          <span className="dashboard-live-dot" aria-hidden="true" />
          DEMO · PRESENTATION ONLY
        </div>

        <nav className="dashboard-nav" aria-label="Dashboard sections">
          <p className="dashboard-nav-label">WORKSPACE</p>
          <button
            aria-current={section === 'overview' ? 'page' : undefined}
            className={`dashboard-nav-item${section === 'overview' ? ' is-active' : ''}`}
            onClick={() => navigateTo('overview')}
            type="button"
          >
            <span className="dashboard-nav-icon" aria-hidden="true">◫</span>
            Overview
          </button>
          <button
            aria-current={section === 'verification-queue' ? 'page' : undefined}
            className={`dashboard-nav-item${section === 'verification-queue' ? ' is-active' : ''}`}
            onClick={() => navigateTo('verification-queue')}
            type="button"
          >
            <span className="dashboard-nav-icon" aria-hidden="true">✓</span>
            Verification Queue
            <span className="dashboard-nav-count" aria-label="3 demo requests">03</span>
          </button>
        </nav>

        <div className="dashboard-sidebar-bottom">
          <div className="dashboard-profile">
            <span className="dashboard-avatar" aria-hidden="true">DA</span>
            <span className="dashboard-profile-copy">
              <strong>Demo Admin</strong>
              <small>Full Admin · DEMO</small>
            </span>
            <span className="dashboard-profile-menu" aria-hidden="true">···</span>
          </div>
          <p className="dashboard-sidebar-footnote">No account or session is active.</p>
        </div>
      </aside>

      <div className="dashboard-main-column">
        <header className="dashboard-topbar">
          <div className="dashboard-topbar-left">
            <button
              aria-controls="admin-dashboard-navigation"
              aria-expanded={mobileNavOpen}
              aria-label={mobileNavOpen ? 'Close navigation' : 'Open navigation'}
              className="dashboard-menu-toggle"
              onClick={() => setMobileNavOpen((open) => !open)}
              type="button"
            >
              <span aria-hidden="true">{mobileNavOpen ? '×' : '☰'}</span>
            </button>
            <div className="dashboard-breadcrumb">
              <span>Admin</span><span aria-hidden="true">/</span>
              <strong>{section === 'overview' ? 'Overview' : 'Verification Queue'}</strong>
            </div>
          </div>
          <div className="dashboard-topbar-actions">
            <span className="dashboard-demo-pill"><span aria-hidden="true">●</span> DEMO DATA</span>
            <button
              aria-label="Log out placeholder; exits the dashboard preview only"
              className="dashboard-logout"
              onClick={onExitPreview}
              title="Presentation-only placeholder. No session is active."
              type="button"
            >
              <span aria-hidden="true">↗</span>
              <span>Log out</span>
            </button>
          </div>
        </header>

        <div className="dashboard-content" id="dashboard-main">
          <div className="dashboard-preview-banner" role="note">
            <span className="dashboard-preview-banner-icon" aria-hidden="true">i</span>
            <span><strong>Presentation preview.</strong> No authentication, session, API, or live data is connected.</span>
          </div>

          {section === 'overview' ? (
            <section aria-labelledby="overview-title" aria-busy={dataState === 'loading'}>
              <div className="dashboard-page-heading">
                <div>
                  <p className="dashboard-eyebrow">ADMIN WORKSPACE <span>· DEMO</span></p>
                  <h1 id="overview-title">Overview</h1>
                  <p className="dashboard-page-description">
                    A read-only snapshot of documented verification and account metrics.
                  </p>
                </div>
                <span className="dashboard-date-chip">DEMO SNAPSHOT</span>
              </div>

              <PreviewStatePanel
                state={dataState}
                emptyTitle="No demo overview data"
                emptyDescription="There are no sample metrics to display in this preview state."
              >
                <div className="dashboard-metrics-grid">
                  <MetricCard
                    detail="Requests currently in pending status"
                    icon="⌁"
                    label="Pending verifications"
                    value="08"
                  />
                  <MetricCard
                    detail="Accounts created in the previous 7 days"
                    icon="＋"
                    label="New users · last 7 days"
                    value="24"
                  />
                  <MetricCard
                    detail="Oldest pending request · submitted first"
                    icon="◷"
                    label="Oldest waiting request"
                    value="2h 14m"
                  />
                </div>

                <section className="dashboard-panel overview-queue-panel" aria-labelledby="queue-preview-title">
                  <div className="dashboard-panel-heading">
                    <div>
                      <p className="dashboard-eyebrow">AD-MOD-03 <span>· DEMO</span></p>
                      <h2 id="queue-preview-title">Verification queue preview</h2>
                    </div>
                    <button
                      className="dashboard-text-button"
                      onClick={() => navigateTo('verification-queue')}
                      type="button"
                    >
                      View queue <span aria-hidden="true">→</span>
                    </button>
                  </div>
                  <p className="dashboard-panel-description">
                    Pending sample requests, ordered oldest first. No evidence or personal documents are loaded.
                  </p>
                  <div className="dashboard-queue-preview">
                    {demoRequests.slice(0, 3).map((request) => (
                      <button
                        className="dashboard-preview-row"
                        key={request.id}
                        onClick={() => {
                          setSelectedRequestId(request.id)
                          navigateTo('verification-queue')
                        }}
                        type="button"
                      >
                        <span className="dashboard-request-avatar" aria-hidden="true">
                          {request.applicant.slice(-1)}
                        </span>
                        <span className="dashboard-preview-row-main">
                          <strong>{request.applicant}</strong>
                          <small>{request.id} <span aria-hidden="true">·</span> {request.role}</small>
                        </span>
                        <span className="dashboard-tier-chip">{request.tier}</span>
                        <span className="dashboard-waiting">
                          <strong>{request.waiting}</strong>
                          <small>waiting</small>
                        </span>
                      </button>
                    ))}
                  </div>
                  <p className="dashboard-data-caption">All entries and values above are DEMO data.</p>
                </section>
              </PreviewStatePanel>
            </section>
          ) : (
            <section aria-labelledby="verification-title" aria-busy={dataState === 'loading'}>
              <div className="dashboard-page-heading">
                <div>
                  <p className="dashboard-eyebrow">AD-MOD-03 <span>· DEMO</span></p>
                  <h1 id="verification-title">Verification Queue</h1>
                  <p className="dashboard-page-description">
                    Read-only Tier 1 request presentation. No evidence is loaded and no decisions can be submitted.
                  </p>
                </div>
                <span className="dashboard-read-only-chip"><span aria-hidden="true">◉</span> READ ONLY</span>
              </div>

              <PreviewStatePanel
                state={dataState}
                emptyTitle="No requests waiting"
                emptyDescription="The demo queue is empty in this preview state."
              >
                <section className="dashboard-panel queue-panel" aria-label="Demo verification requests">
                  <div className="dashboard-queue-toolbar">
                    <div>
                      <h2>Pending requests <span className="demo-tag">DEMO</span></h2>
                      <p>Oldest first · <span aria-live="polite">{matchCount} demo entries</span></p>
                    </div>
                    <div className="dashboard-search">
                      <label className="visually-hidden" htmlFor="demo-queue-search">Search demo requests</label>
                      <span aria-hidden="true">⌕</span>
                      <input
                        autoComplete="off"
                        id="demo-queue-search"
                        onChange={(event) => {
                          setSearch(event.target.value)
                          changePage(1)
                        }}
                        placeholder="Search demo requests"
                        type="search"
                        value={search}
                      />
                    </div>
                  </div>
                  {entries.length === 0 ? (
                    <div className="dashboard-inline-empty" role="status">
                      No demo requests match this search.
                    </div>
                  ) : (
                    <div className="dashboard-queue-layout">
                      <div className="dashboard-request-list" aria-label="Demo requests, oldest first">
                        {entries.map((request) => (
                            <button
                              aria-current={selectedRequest?.id === request.id ? 'true' : undefined}
                              className={`dashboard-request-item${selectedRequest?.id === request.id ? ' is-selected' : ''}`}
                              key={request.id}
                              onClick={() => setSelectedRequestId(request.id)}
                              type="button"
                            >
                              <span className="dashboard-request-avatar" aria-hidden="true">
                                {request.applicant.slice(-1)}
                              </span>
                              <span className="dashboard-request-copy">
                                <strong>{request.applicant}</strong>
                                <small>{request.id}</small>
                                <span className="dashboard-request-meta">{request.role} · {request.tier}</span>
                              </span>
                              <span className="dashboard-request-wait">{request.waiting}</span>
                            </button>
                          ))}
                      </div>

                      {selectedRequest ? (
                        <article className="dashboard-request-detail" aria-labelledby="request-detail-title">
                          <div className="dashboard-detail-heading">
                            <div>
                              <p className="dashboard-eyebrow">REQUEST DETAILS <span>· DEMO</span></p>
                              <h3 id="request-detail-title">{selectedRequest.applicant}</h3>
                            </div>
                            <span className="dashboard-status-chip"><span aria-hidden="true">●</span> Pending</span>
                          </div>
                          <dl className="dashboard-detail-list">
                            <div><dt>Request ID</dt><dd>{selectedRequest.id}</dd></div>
                            <div><dt>Applicant role</dt><dd>{selectedRequest.role}</dd></div>
                            <div><dt>Tier requested</dt><dd>{selectedRequest.tier}</dd></div>
                            <div><dt>Waiting time</dt><dd>{selectedRequest.waiting}</dd></div>
                          </dl>
                          <div className="dashboard-demo-note">
                            <span className="dashboard-demo-note-icon" aria-hidden="true">i</span>
                            <p>{selectedRequest.note}</p>
                          </div>
                          <p className="dashboard-read-only-note">
                            Details are illustrative only. No evidence, history, or decision controls are available.
                          </p>
                        </article>
                      ) : null}
                    </div>
                  )}
                  {pageCount > 1 && (
                    <nav className="dashboard-state-buttons dashboard-queue-pagination" aria-label="Demo queue pagination">
                      <button disabled={currentPage === 1} onClick={() => changePage(currentPage - 1)} type="button">
                        Previous
                      </button>
                      <span role="status">Page {currentPage} of {pageCount}</span>
                      <button disabled={currentPage === pageCount} onClick={() => changePage(currentPage + 1)} type="button">
                        Next
                      </button>
                    </nav>
                  )}
                  <p className="dashboard-data-caption">Names, IDs, roles, tiers and waiting times are DEMO values.</p>
                </section>
              </PreviewStatePanel>
            </section>
          )}

          <details className="dashboard-state-tools">
            <summary>DEMO preview states</summary>
            <p>Change presentation states only. These controls do not make requests or alter real data.</p>
            <div className="dashboard-state-buttons" role="group" aria-label="Choose DEMO presentation state">
              {(['data', 'loading', 'empty', 'error'] as const).map((state) => (
                <button
                  aria-pressed={dataState === state}
                  className={dataState === state ? 'is-selected' : ''}
                  key={state}
                  onClick={() => setDataState(state)}
                  type="button"
                >
                  {state === 'data' ? 'DEMO data' : state[0].toUpperCase() + state.slice(1)}
                </button>
              ))}
            </div>
          </details>
          <footer className="dashboard-footer">
            <span>Vault Ventures Admin UI preview</span>
            <span>DEMO DATA · No live system connected</span>
          </footer>
        </div>
      </div>
    </main>
  )
}

export default AdminDashboard
