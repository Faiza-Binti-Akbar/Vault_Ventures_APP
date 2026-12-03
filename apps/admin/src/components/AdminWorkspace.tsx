import { useEffect, useRef, useState, type ReactNode } from 'react'
import './admin-workspace.css'

const sections = [
  ['overview', 'Overview', 'Platform metrics and verification workload.'],
  ['participants', 'User Management', 'Find participants and review account details.'],
  ['verification', 'Verification Queue', 'Review pending Tier 1 requests and record decisions.'],
  ['businesses', 'Business Review', 'Review Stage 1 listings and record moderation actions.'],
  ['audit', 'Audit Log', 'Browse redacted administrative events.'],
] as const

export type WorkspaceSection = typeof sections[number][0]
type IconName = WorkspaceSection | 'menu' | 'chevron' | 'logout' | 'key' | 'close'

const icons: Record<IconName, string> = {
  overview: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  participants: 'M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2m17 0v-2a4 4 0 0 0-3-4M13.5 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Zm3-4a4 4 0 0 1 0 8',
  verification: 'M12 22s7-3.5 7-10V5l-7-3-7 3v7c0 6.5 7 10 7 10Zm-3-10 2 2 4-4',
  businesses: 'M3 8h18v13H3zM8 8V4h8v4M3 13h18m-11 0v2h4v-2',
  audit: 'M6 3h9l4 4v14H6zM14 3v5h5M9 12h7m-7 4h7',
  menu: 'M4 6h16M4 12h16M4 18h16',
  chevron: 'm7 10 5 5 5-5',
  logout: 'M10 17l5-5-5-5m5 5H3m9-8h7a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-7',
  key: 'M15 14a5 5 0 1 0-5-5l-7 7v4h4v-3h3l2-3',
  close: 'm6 6 12 12M18 6 6 18',
}

function Icon({ name }: { name: IconName }) {
  return <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icons[name]} /></svg>
}

export function WorkspaceSkeleton({ label, lines = 3 }: { label: string; lines?: number }) {
  return <div className="workspace-skeleton" role="status">
    <span className="visually-hidden">{label}</span>
    {Array.from({ length: lines }, (_, index) => <span key={index} aria-hidden="true" />)}
  </div>
}

export function WorkspaceStatus({ status }: { status: string }) {
  return <span className="workspace-status" data-status={status}>{status.replaceAll('_', ' ')}</span>
}

export default function AdminWorkspace({ section, onNavigate, onLogout, onManageRecovery, busy, error, children }: {
  section: WorkspaceSection
  onNavigate: (section: WorkspaceSection) => void
  onLogout: () => void
  onManageRecovery: () => void
  busy: boolean
  error: string
  children: ReactNode
}) {
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const menu = useRef<HTMLDetailsElement>(null)
  const openNavigation = useRef<HTMLButtonElement>(null)
  const closeNavigation = useRef<HTMLButtonElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const title = sections.find(([id]) => id === section)

  function closeMobile() {
    setMobileOpen(false)
    requestAnimationFrame(() => openNavigation.current?.focus())
  }

  useEffect(() => {
    if (mobileOpen) closeNavigation.current?.focus()
  }, [mobileOpen])

  useEffect(() => {
    const narrow = window.matchMedia('(max-width: 760px)')
    const closeOnDesktop = () => { if (!narrow.matches) setMobileOpen(false) }
    const closeProfile = (event: PointerEvent) => {
      if (menu.current?.open && event.target instanceof Node && !menu.current.contains(event.target)) {
        menu.current.open = false
      }
    }
    narrow.addEventListener('change', closeOnDesktop)
    document.addEventListener('pointerdown', closeProfile)
    return () => {
      narrow.removeEventListener('change', closeOnDesktop)
      document.removeEventListener('pointerdown', closeProfile)
    }
  }, [])

  function navigate(next: WorkspaceSection) {
    setMobileOpen(false)
    onNavigate(next)
    requestAnimationFrame(() => heading.current?.focus())
  }

  return (
    <div className="workspace-shell" data-collapsed={collapsed} data-drawer={mobileOpen}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        if (menu.current?.open) {
          menu.current.open = false
          menu.current.querySelector('summary')?.focus()
        } else if (mobileOpen) closeMobile()
      }}>
      <a className="dashboard-skip-link" href="#workspace-main">Skip to dashboard content</a>
      {mobileOpen && <button className="workspace-scrim" type="button" aria-label="Close navigation" onClick={closeMobile} />}
      <aside className="workspace-sidebar" id="workspace-navigation">
        <div className="workspace-brand">
          <span className="workspace-brand-mark" aria-hidden="true">V</span>
          <span className="workspace-brand-name">Vault Ventures<small>Admin workspace</small></span>
          <button className="workspace-icon-button workspace-close-nav" type="button" aria-label="Close navigation"
            ref={closeNavigation} onClick={closeMobile}><Icon name="close" /></button>
        </div>
        <nav aria-label="Admin workspace">
          {sections.map(([id, label]) => (
            <button key={id} type="button" className="workspace-nav-item" title={label} aria-label={label}
              aria-current={section === id ? 'page' : undefined} disabled={busy} onClick={() => navigate(id)}>
              <Icon name={id} /><span>{label}</span>
            </button>
          ))}
        </nav>
      </aside>
      <div className="workspace-body" inert={mobileOpen}>
        <header className="workspace-topbar">
          <div className="workspace-topbar-group">
            <button className="workspace-icon-button workspace-collapse-nav" type="button"
              aria-label={collapsed ? 'Expand navigation' : 'Collapse navigation'} aria-controls="workspace-navigation"
              aria-expanded={!collapsed} onClick={() => setCollapsed((value) => !value)}><Icon name="menu" /></button>
            <button className="workspace-icon-button workspace-open-nav" type="button" aria-label="Open navigation"
              aria-controls="workspace-navigation" aria-expanded={mobileOpen} ref={openNavigation}
              onClick={() => setMobileOpen(true)}><Icon name="menu" /></button>
            <span className="workspace-environment">Local development</span>
          </div>
          <details className="workspace-profile" ref={menu}>
            <summary aria-label="Admin profile menu">
              <span className="workspace-avatar" aria-hidden="true">A</span>
              <span className="workspace-profile-label">Admin</span><Icon name="chevron" />
            </summary>
            <div className="workspace-profile-actions">
              <button type="button" disabled={busy} onClick={() => {
                if (menu.current) menu.current.open = false
                onManageRecovery()
              }}><Icon name="key" /> Manage recovery codes</button>
              <button type="button" disabled={busy} onClick={() => {
                if (menu.current) menu.current.open = false
                onLogout()
              }}><Icon name="logout" /> Sign out</button>
            </div>
          </details>
        </header>
        <main id="workspace-main" className="workspace-main">
          <div className="workspace-page-heading">
            <h1 tabIndex={-1} ref={heading}>{title?.[1]}</h1>
            <p>{title?.[2]}</p>
          </div>
          {error && <p className="workspace-alert workspace-alert-error" role="alert">{error}</p>}
          {children}
        </main>
      </div>
    </div>
  )
}
