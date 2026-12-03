import { useCallback, useEffect, useState, type FormEvent } from 'react'
import VerificationWorkflow from './VerificationWorkflow'
import DevelopmentOverview from './DevelopmentOverview'
import ParticipantDirectory from './ParticipantDirectory'
import AdminWorkspace, { type WorkspaceSection } from './AdminWorkspace'
import AdminAuthShell from './AdminAuthShell'
import BusinessReviewPage from './BusinessReviewPage'
import AuditLogPage from './AuditLogPage'
import AdditionalOverviewMetrics from './AdditionalOverviewMetrics'
import { AdminAuthError, createDevelopmentAdminAuthClient, developmentAuthMessage, type AdminSession } from './development-admin-auth-client'

const client = createDevelopmentAdminAuthClient()
type Stage = 'checking' | 'login' | 'mfa' | 'recovery' | 'enroll' | 'codes' | 'regenerate' | 'authenticated' | 'expired'

export default function DevelopmentAdminAuth() {
  const [stage, setStage] = useState<Stage>('checking')
  const [session, setSession] = useState<AdminSession | null>(null)
  const [section, setSection] = useState<WorkspaceSection>('overview')
  const [decisionSaving, setDecisionSaving] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [passwordVisible, setPasswordVisible] = useState(false)
  const [code, setCode] = useState('')
  const [setupKey, setSetupKey] = useState('')
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [invalidField, setInvalidField] = useState<'email' | 'password' | 'code' | null>(null)

  const changeStage = useCallback((next: Stage) => {
    setStage(next)
    setCode('')
    setPassword('')
    setPasswordVisible(false)
    setSetupKey('')
    setRecoveryCodes([])
    setError('')
    setInvalidField(null)
  }, [])

  const expired = useCallback(() => {
    setSession(null)
    setSection('overview')
    changeStage('expired')
  }, [changeStage])

  const establish = useCallback(({ recoveryCodes: codes, ...current }: AdminSession) => {
    setSession(current)
    changeStage(codes ? 'codes' : 'authenticated')
    if (codes) setRecoveryCodes(codes)
  }, [changeStage])

  useEffect(() => {
    let active = true
    client.session().then(
      (current) => { if (active) establish(current) },
      (failure) => {
        if (!active) return
        changeStage('login')
        if (!(failure instanceof AdminAuthError && failure.status === 401)) {
          setError('The local authentication service is unavailable.')
        }
      },
    )
    return () => { active = false }
  }, [changeStage, establish])

  useEffect(() => {
    if (!session) return
    let active = true
    const deadline = Math.min(Date.parse(session.idleExpiresAt), Date.parse(session.absoluteExpiresAt))
    let timer: number
    async function check() {
      try {
        const current = await client.session()
        if (active) setSession(current)
      } catch (failure) {
        if (!active) return
        if (failure instanceof AdminAuthError && failure.status === 401) expired()
        else timer = window.setTimeout(check, 5000)
      }
    }
    timer = window.setTimeout(check, Math.max(0, deadline - Date.parse(session.serverNow) + 100))
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [expired, session])

  async function run(action: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (failure) {
      setError(developmentAuthMessage(failure, stage))
    } finally {
      setBusy(false)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    if (stage === 'login' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setInvalidField('email')
      setError('Enter a valid email address.')
      return
    }
    if (stage === 'login' && !password) {
      setInvalidField('password')
      setError('Enter your password.')
      return
    }
    if (stage === 'recovery' && !/^[\w-]{22}$/.test(code.trim())) {
      setInvalidField('code')
      setError('Enter one of your 22-character recovery codes.')
      return
    }
    if ((stage === 'mfa' || stage === 'enroll' || stage === 'regenerate') && !/^\d{6}$/.test(code)) {
      setInvalidField('code')
      setError('Enter the six digits displayed in your authenticator.')
      return
    }
    setInvalidField(null)
    await run(async () => {
      if (stage === 'login') {
        try {
          changeStage((await client.login(email.trim(), password)).stage)
        } finally {
          setPassword('')
          setPasswordVisible(false)
        }
      } else if (stage === 'mfa') {
        establish(await client.verify(code))
      } else if (stage === 'recovery') {
        changeStage((await client.recover(code.trim())).stage)
      } else if (stage === 'enroll') {
        establish(await client.confirmEnrollment(code))
      } else if (stage === 'regenerate') {
        const result = await client.regenerate(code)
        changeStage('codes')
        setRecoveryCodes(result.recoveryCodes)
      }
    })
  }

  function logout() {
    void run(async () => {
      await client.logout()
      setSession(null)
      setSection('overview')
      changeStage('login')
    })
  }

  if (stage === 'authenticated') {
    return (
      <AdminWorkspace section={section} onNavigate={setSection} onLogout={logout}
        onManageRecovery={() => changeStage('regenerate')} busy={busy || decisionSaving} error={error}>
        {section === 'overview' && <>
          <DevelopmentOverview onUnauthorized={expired} />
          <AdditionalOverviewMetrics onUnauthorized={expired} />
          <AuditLogPage onUnauthorized={expired} recent />
        </>}
        {section === 'participants' && <ParticipantDirectory onUnauthorized={expired} onSaving={setDecisionSaving} />}
        {section === 'verification' && <VerificationWorkflow onSessionExpired={expired} onSavingChange={setDecisionSaving} />}
        {section === 'businesses' && <BusinessReviewPage onUnauthorized={expired} onSaving={setDecisionSaving} />}
        {section === 'audit' && <AuditLogPage onUnauthorized={expired} />}
      </AdminWorkspace>
    )
  }

  const copy: Record<Exclude<Stage, 'authenticated'>, { title: string; description: string }> = {
    checking: { title: 'Checking your session', description: 'Connecting to the local Admin workspace.' },
    login: { title: 'Sign in to Admin', description: 'Use your synthetic Admin credentials to access the local workspace.' },
    mfa: { title: 'Verify your identity', description: 'Enter the current code from your authenticator app.' },
    recovery: { title: 'Use a recovery code', description: 'You will need to set up your authenticator again before returning to the workspace.' },
    enroll: { title: 'Set up your authenticator', description: 'Add a time-based account in your authenticator, then verify the current code.' },
    codes: { title: 'Save your recovery codes', description: 'These ten single-use codes are shown once. Store them before continuing.' },
    regenerate: { title: 'Regenerate recovery codes', description: 'Verify your identity to replace your set. Your previous codes will stop working.' },
    expired: { title: 'Session expired', description: 'Sign in again to return to the Admin workspace.' },
  }
  const { title, description } = copy[stage]
  const showCodeForm = stage === 'mfa' || stage === 'recovery' || stage === 'regenerate' || (stage === 'enroll' && setupKey)
  const canCancel = stage === 'mfa' || stage === 'enroll' || stage === 'recovery'

  function clearValidation() {
    setError('')
    setInvalidField(null)
  }

  return (
    <AdminAuthShell notice="Local development. Use your synthetic Admin account.">
      <section className="auth-card development-auth-card" aria-labelledby="development-auth-title" aria-busy={busy || stage === 'checking'}>
        <div className="card-heading">
          <p className="eyebrow">{stage === 'login' ? 'WELCOME BACK' : 'ADMIN ACCESS'}</p>
          <h2 id="development-auth-title">{title}</h2>
          <p className="card-description">{description}</p>
        </div>
        {error && (
          <div className="message message-error" id="development-auth-error" role="alert">
            <span className="message-symbol" aria-hidden="true">!</span>
            <span>{error}</span>
          </div>
        )}
        {stage === 'checking' && (
          <div className="development-auth-actions" role="status">
            <span className="dashboard-state-spinner" aria-hidden="true" />
            <span>Checking your session...</span>
          </div>
        )}
        {stage === 'login' && (
          <form className="auth-form" onSubmit={submit} noValidate>
            <div className="field">
              <label htmlFor="development-admin-email">Email address</label>
              <input id="development-admin-email" name="email" type="email" autoComplete="username"
                placeholder="Enter your development email" disabled={busy} required value={email}
                aria-invalid={invalidField === 'email'} aria-describedby={invalidField === 'email' ? 'development-auth-error' : undefined}
                onChange={(event) => { setEmail(event.target.value); clearValidation() }} />
            </div>
            <div className="field">
              <label htmlFor="development-admin-password">Password</label>
              <div className="password-input">
                <input id="development-admin-password" name="password" type={passwordVisible ? 'text' : 'password'}
                  autoComplete="current-password" placeholder="Enter your password" disabled={busy} required value={password}
                  aria-invalid={invalidField === 'password'} aria-describedby={invalidField === 'password' ? 'development-auth-error' : undefined}
                  onChange={(event) => { setPassword(event.target.value); clearValidation() }} />
                <button className="visibility-toggle" type="button" aria-label={passwordVisible ? 'Hide password' : 'Show password'}
                  aria-pressed={passwordVisible} disabled={busy} onClick={() => setPasswordVisible((value) => !value)}>
                  {passwordVisible ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>
            <AuthAction busy={busy} busyLabel="Signing in..." label="Sign in" type="submit" />
          </form>
        )}
        {stage === 'enroll' && (setupKey ? (
          <div className="development-auth-setup">
            <p className="card-description">Enter this setup key in your authenticator app.</p>
            <code>{setupKey}</code>
          </div>
        ) : (
          <div className="development-auth-actions">
            <AuthAction busy={busy} busyLabel="Creating setup key..." label="Create setup key" onClick={() => void run(async () => {
              setSetupKey((await client.beginEnrollment()).setupKey)
            })} />
          </div>
        ))}
        {showCodeForm && (
          <form className="auth-form" onSubmit={submit} noValidate>
            <div className="field">
              <label htmlFor="development-admin-code">{stage === 'recovery' ? 'Recovery code' : 'Six-digit authenticator code'}</label>
              <input id="development-admin-code" name="code" type="text" disabled={busy}
                autoComplete={stage === 'recovery' ? 'off' : 'one-time-code'}
                inputMode={stage === 'recovery' ? 'text' : 'numeric'}
                spellCheck={false} maxLength={stage === 'recovery' ? 64 : 6} required value={code}
                aria-invalid={invalidField === 'code'} aria-describedby={invalidField === 'code' ? 'development-auth-error' : undefined}
                className={stage === 'recovery' ? undefined : 'code-input'}
                onChange={(event) => { setCode(event.target.value); clearValidation() }} />
            </div>
            <AuthAction busy={busy} busyLabel="Verifying..." label={stage === 'regenerate' ? 'Replace recovery codes' : 'Continue'} type="submit" />
          </form>
        )}
        {stage === 'codes' && (
          <div className="development-auth-actions">
            <ol className="development-recovery-codes">{recoveryCodes.map((value) => <li key={value}><code>{value}</code></li>)}</ol>
            <AuthAction busy={false} label="Continue to Admin workspace" onClick={() => changeStage('authenticated')} />
          </div>
        )}
        {stage === 'expired' && (
          <div className="development-auth-actions">
            <AuthAction busy={false} label="Sign in again" onClick={() => changeStage('login')} />
          </div>
        )}
        {(canCancel || stage === 'regenerate') && (
          <div className="development-auth-links">
            {stage === 'mfa' && <button className="back-link" disabled={busy} type="button" onClick={() => changeStage('recovery')}>Use a recovery code</button>}
            {stage === 'recovery' && <button className="back-link" disabled={busy} type="button" onClick={() => changeStage('mfa')}>Use authenticator code</button>}
            {stage === 'regenerate' && <button className="back-link" disabled={busy} type="button" onClick={() => changeStage('authenticated')}>Back to Admin workspace</button>}
            {canCancel && <button className="back-link" type="button" disabled={busy} onClick={logout}>Cancel and sign out</button>}
          </div>
        )}
      </section>
    </AdminAuthShell>
  )
}

function AuthAction({ busy, busyLabel, label, type = 'button', onClick }: {
  busy: boolean
  busyLabel?: string
  label: string
  type?: 'button' | 'submit'
  onClick?: () => void
}) {
  return (
    <button className="primary-button" type={type} disabled={busy} onClick={onClick}>
      {busy && <span className="spinner" aria-hidden="true" />}
      {busy ? busyLabel : label}
    </button>
  )
}
