import { FormEvent, StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import AdminDashboard from './components/AdminDashboard'
import DevelopmentAdminAuth from './components/DevelopmentAdminAuth'
import './styles.css'

type View =
  | 'login'
  | 'login-loading'
  | 'login-error'
  | 'mfa'
  | 'mfa-error'
  | 'enrollment'
  | 'expired'
  | 'denied'
  | 'dashboard'

type ValidationField = 'email' | 'password' | 'code' | null

function App() {
  const [view, setView] = useState<View>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [passwordVisible, setPasswordVisible] = useState(false)
  const [code, setCode] = useState('')
  const [validationError, setValidationError] = useState('')
  const [invalidField, setInvalidField] = useState<ValidationField>(null)

  const openView = (nextView: View) => {
    setView(nextView)
    setValidationError('')
    setInvalidField(null)
  }

  const handleLoginSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setValidationError('')
    setInvalidField(null)

    if (!email.trim()) {
      setValidationError('Enter your email address.')
      setInvalidField('email')
      return
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setValidationError('Enter a valid email address.')
      setInvalidField('email')
      return
    }

    if (!password) {
      setValidationError('Enter your password.')
      setInvalidField('password')
      return
    }

    setView('login-error')
  }

  const handleMfaSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setValidationError('')
    setInvalidField(null)

    if (!/^\d{6}$/.test(code)) {
      setValidationError('Enter the 6-digit verification code.')
      setInvalidField('code')
      return
    }

    setView('mfa-error')
  }

  if (import.meta.env.DEV && import.meta.env.MODE === 'verification-development') {
    return <DevelopmentAdminAuth />
  }

  if (view === 'dashboard') {
    return <AdminDashboard onExitPreview={() => openView('login')} />
  }

  const isLoginLoading = view === 'login-loading'

  return (
    <main className="app-shell">
      <section className="brand-panel" aria-label="Vault Ventures">
        <a className="wordmark" href="#main-content" aria-label="Vault Ventures Admin home">
          <span className="wordmark-mark" aria-hidden="true">V</span>
          <span>VAULT VENTURES</span>
        </a>

        <div className="brand-copy">
          <p className="eyebrow">ADMIN WORKSPACE</p>
          <h1>Welcome to your<br />workspace.</h1>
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
            <span>UI preview only. No authentication request is made.</span>
          </div>

          {view === 'login' || view === 'login-loading' || view === 'login-error' ? (
            <section className="auth-card" aria-labelledby="login-title" aria-busy={isLoginLoading}>
              <div className="card-heading">
                <p className="eyebrow">WELCOME BACK</p>
                <h2 id="login-title">Sign in to Admin</h2>
                <p className="card-description">Enter your details to access the Admin workspace.</p>
              </div>

              {view === 'login-error' && (
                <div className="message message-error" role="alert">
                  <span className="message-symbol" aria-hidden="true">!</span>
                  <span>Authentication is not connected. No network request was made.</span>
                </div>
              )}

              <form className="auth-form" onSubmit={handleLoginSubmit} noValidate>
                <div className="field">
                  <label htmlFor="admin-email">Email address</label>
                  <input
                    autoComplete="username"
                    disabled={isLoginLoading}
                    id="admin-email"
                    name="email"
                    placeholder="admin@example.com"
                    type="email"
                    value={email}
                    aria-describedby={validationError ? 'login-validation-error' : undefined}
                    aria-invalid={invalidField === 'email'}
                    onChange={(event) => {
                      setEmail(event.target.value)
                      setValidationError('')
                      setInvalidField(null)
                    }}
                  />
                </div>

                <div className="field">
                  <div className="field-label-row">
                    <label htmlFor="admin-password">Password</label>
                    <span className="field-hint">Keep your password private</span>
                  </div>
                  <div className="password-input">
                    <input
                      autoComplete="current-password"
                      disabled={isLoginLoading}
                      id="admin-password"
                      name="password"
                      placeholder="Enter your password"
                      type={passwordVisible ? 'text' : 'password'}
                      value={password}
                      aria-describedby={validationError ? 'login-validation-error' : undefined}
                      aria-invalid={invalidField === 'password'}
                      onChange={(event) => {
                        setPassword(event.target.value)
                        setValidationError('')
                        setInvalidField(null)
                      }}
                    />
                    <button
                      aria-label={passwordVisible ? 'Hide password' : 'Show password'}
                      aria-pressed={passwordVisible}
                      className="visibility-toggle"
                      disabled={isLoginLoading}
                      onClick={() => setPasswordVisible((visible) => !visible)}
                      type="button"
                    >
                      {passwordVisible ? 'Hide' : 'Show'}
                    </button>
                  </div>
                </div>

                {validationError && (
                  <p className="validation-error" id="login-validation-error" role="alert">
                    {validationError}
                  </p>
                )}

                <button className="primary-button" disabled={isLoginLoading} type="submit">
                  {isLoginLoading ? (
                    <>
                      <span className="spinner" aria-hidden="true" />
                      Loading preview
                    </>
                  ) : (
                    <>
                      Continue
                      <span aria-hidden="true">→</span>
                    </>
                  )}
                </button>
              </form>

              <div className="card-footnote">
                <span className="footnote-icon" aria-hidden="true">◇</span>
                <span>Additional verification may be required.</span>
              </div>
            </section>
          ) : null}

          {view === 'mfa' || view === 'mfa-error' ? (
            <section className="auth-card" aria-labelledby="mfa-title">
              <button className="back-link" onClick={() => openView('login')} type="button">
                <span aria-hidden="true">←</span> Back to sign in
              </button>
              <div className="card-heading mfa-heading">
                <span className="step-icon" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none">
                    <rect x="5" y="10" width="14" height="10" rx="2" stroke="currentColor" strokeWidth="1.5" />
                    <path d="M8 10V7a4 4 0 0 1 8 0v3" stroke="currentColor" strokeWidth="1.5" />
                    <path d="M12 14v2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                  </svg>
                </span>
                <p className="eyebrow">TWO-STEP VERIFICATION</p>
                <h2 id="mfa-title">Verify it’s you</h2>
                <p className="card-description">
                  Enter the 6-digit code from your authenticator app.
                </p>
              </div>

              {view === 'mfa-error' && (
                <div className="message message-error" role="alert">
                  <span className="message-symbol" aria-hidden="true">!</span>
                  <span>MFA verification is not connected. No code was submitted.</span>
                </div>
              )}

              <form className="auth-form" onSubmit={handleMfaSubmit} noValidate>
                <div className="field">
                  <label htmlFor="mfa-code">6-digit verification code</label>
                  <input
                    autoComplete="one-time-code"
                    className="code-input"
                    id="mfa-code"
                    inputMode="numeric"
                    maxLength={6}
                    name="code"
                    placeholder="000000"
                    type="text"
                    value={code}
                    aria-describedby={validationError ? 'mfa-validation-error' : 'mfa-hint'}
                    aria-invalid={invalidField === 'code'}
                    onChange={(event) => {
                      setCode(event.target.value.replace(/\D/g, '').slice(0, 6))
                      setValidationError('')
                      setInvalidField(null)
                    }}
                  />
                  <p className="field-hint field-hint-block" id="mfa-hint">
                    Codes are shown here for presentation only and are not verified.
                  </p>
                </div>
                {validationError && (
                  <p className="validation-error" id="mfa-validation-error" role="alert">
                    {validationError}
                  </p>
                )}
                <button className="primary-button" type="submit">
                  Verify code <span aria-hidden="true">→</span>
                </button>
              </form>
            </section>
          ) : null}

          {view === 'enrollment' && (
            <section className="auth-card state-card" aria-labelledby="enrollment-title">
              <span className="step-icon state-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none">
                  <rect x="5" y="10" width="14" height="10" rx="2" stroke="currentColor" strokeWidth="1.5" />
                  <path d="M8 10V7a4 4 0 0 1 8 0v3" stroke="currentColor" strokeWidth="1.5" />
                </svg>
              </span>
              <p className="eyebrow">MULTI-FACTOR AUTHENTICATION</p>
              <h2 id="enrollment-title">Set up verification</h2>
              <p className="card-description">
                MFA enrollment is a placeholder in this UI preview. No QR code or secret is generated.
              </p>
              <button className="secondary-button" onClick={() => openView('mfa')} type="button">
                View verification screen
              </button>
            </section>
          )}

          {view === 'expired' && (
            <section className="auth-card state-card" aria-labelledby="expired-title">
              <span className="state-symbol state-symbol-warn" aria-hidden="true">↻</span>
              <p className="eyebrow">SESSION STATUS</p>
              <h2 id="expired-title">Your session has expired</h2>
              <p className="card-description">
                Sign in again to continue. This is a presentation state; no session is checked.
              </p>
              <button className="primary-button" onClick={() => openView('login')} type="button">
                Return to sign in <span aria-hidden="true">→</span>
              </button>
            </section>
          )}

          {view === 'denied' && (
            <section className="auth-card state-card" aria-labelledby="denied-title">
              <span className="state-symbol state-symbol-denied" aria-hidden="true">!</span>
              <p className="eyebrow">ACCESS STATUS</p>
              <h2 id="denied-title">Access unavailable</h2>
              <p className="card-description">
                This view does not check or grant permissions. Contact your administrator for assistance.
              </p>
              <button className="secondary-button" onClick={() => openView('login')} type="button">
                Back to sign in
              </button>
            </section>
          )}

          <details className="preview-tools">
            <summary>Preview UI states</summary>
            <p>These controls only change the screen shown. They do not authenticate or grant access.</p>
            <div className="preview-grid" aria-label="Choose a UI preview state">
              <button onClick={() => openView('login')} type="button">Login</button>
              <button onClick={() => openView('login-loading')} type="button">Login loading</button>
              <button onClick={() => openView('login-error')} type="button">Login error</button>
              <button onClick={() => openView('mfa')} type="button">TOTP verification</button>
              <button onClick={() => openView('mfa-error')} type="button">MFA error</button>
              <button onClick={() => openView('enrollment')} type="button">Enrollment placeholder</button>
              <button onClick={() => openView('expired')} type="button">Session expired</button>
              <button onClick={() => openView('denied')} type="button">Access denied</button>
              <button onClick={() => openView('dashboard')} type="button">Dashboard DEMO</button>
            </div>
          </details>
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

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
