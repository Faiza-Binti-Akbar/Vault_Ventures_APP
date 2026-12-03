import type { ReactNode } from 'react'

export default function AdminAuthShell({ children, notice }: { children: ReactNode; notice: string }) {
  return (
    <main className="app-shell">
      <section className="brand-panel" aria-label="Vault Ventures">
        <a className="wordmark" href="#main-content" aria-label="Vault Ventures Admin home">
          <span className="wordmark-mark" aria-hidden="true">V</span>
          <span>VAULT VENTURES</span>
        </a>

        <div className="brand-copy">
          <p className="eyebrow">ADMIN WORKSPACE</p>
          <p className="brand-headline">Welcome to your<br />workspace.</p>
          <p className="brand-description">
            A dedicated space for the people who keep every venture moving forward.
          </p>
        </div>

        <div className="brand-art" aria-hidden="true">
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <div className="art-card">
            <span className="art-card-icon">
              <svg viewBox="0 0 24 24" fill="none">
                <path d="M12 3.5 19 6v5.3c0 4.4-2.8 7.7-7 9.2-4.2-1.5-7-4.8-7-9.2V6l7-2.5Z" stroke="currentColor" strokeWidth="1.5" />
                <path d="m9 12 2 2 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <span className="art-card-copy">
              <strong>Admin access</strong>
              <small>Sign in to continue</small>
            </span>
            <span className="art-card-dot" />
          </div>
          <div className="art-caption">A focused workspace for your team</div>
        </div>

        <p className="brand-footer">VAULT VENTURES <span>·</span> ADMIN</p>
      </section>

      <section className="content-panel" id="main-content">
        <div className="content-topline">
          <span className="secure-label">
            <span className="secure-dot" />
            ADMIN PORTAL
          </span>
          <span className="help-copy">Need access? Contact your administrator.</span>
        </div>

        <div className="form-wrap">
          <div className="prototype-notice" role="note">
            <span className="notice-icon" aria-hidden="true">i</span>
            <span>{notice}</span>
          </div>

          {children}
        </div>

        <footer className="content-footer">
          <span>© 2026 Vault Ventures</span>
          <span className="footer-separator" aria-hidden="true">·</span>
          <span>Admin access</span>
        </footer>
      </section>
    </main>
  )
}
