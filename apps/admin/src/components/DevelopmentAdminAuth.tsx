import { useCallback, useEffect, useState, type FormEvent } from 'react'
import VerificationWorkflow from './VerificationWorkflow'
import { AdminAuthError, createDevelopmentAdminAuthClient, type AdminSession } from './development-admin-auth-client'

const client = createDevelopmentAdminAuthClient()
type Stage = 'checking' | 'login' | 'mfa' | 'recovery' | 'enroll' | 'codes' | 'regenerate' | 'authenticated' | 'expired'

export default function DevelopmentAdminAuth() {
  const [stage, setStage] = useState<Stage>('checking')
  const [session, setSession] = useState<AdminSession | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [setupKey, setSetupKey] = useState('')
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const changeStage = useCallback((next: Stage) => {
    setStage(next)
    setCode('')
    setPassword('')
    setSetupKey('')
    setRecoveryCodes([])
    setError('')
  }, [])

  const expired = useCallback(() => {
    setSession(null)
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
      setError(failure instanceof Error ? failure.message : 'Unable to complete the request.')
    } finally {
      setBusy(false)
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    await run(async () => {
      if (stage === 'login') {
        try {
          changeStage((await client.login(email, password)).stage)
        } finally {
          setPassword('')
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
      changeStage('login')
    })
  }

  if (stage === 'authenticated') {
    return <>
      {error && <p className="verification-workflow" role="alert">{error}</p>}
      <VerificationWorkflow onExit={logout} onSessionExpired={expired} onManageRecoveryCodes={() => changeStage('regenerate')} />
    </>
  }

  const titles: Record<Exclude<Stage, 'authenticated'>, string> = {
    checking: 'Checking session',
    login: 'Admin sign-in',
    mfa: 'Verify authenticator code',
    recovery: 'Use a recovery code',
    enroll: 'Set up your authenticator',
    codes: 'Save your recovery codes',
    regenerate: 'Regenerate recovery codes',
    expired: 'Session expired',
  }
  const showCodeForm = stage === 'mfa' || stage === 'recovery' || stage === 'regenerate' || (stage === 'enroll' && setupKey)

  return (
    <main className="verification-workflow">
      <section className="dashboard-panel verification-panel" aria-busy={busy || stage === 'checking'}>
        <h1>{titles[stage]}</h1>
        <p>Synthetic local development</p>
        {error && <p role="alert">{error}</p>}
        {stage === 'checking' && <p role="status">Checking your session...</p>}
        {stage === 'login' && (
          <form className="verification-form" onSubmit={submit}>
            <label>Email<input type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
            <label>Password<input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></label>
            <button type="submit" disabled={busy}>{busy ? 'Signing in...' : 'Sign in'}</button>
          </form>
        )}
        {stage === 'enroll' && (setupKey ? (
          <p>Add a time-based account in your authenticator using this setup key <code>{setupKey}</code></p>
        ) : (
          <button type="button" disabled={busy} onClick={() => void run(async () => {
            setSetupKey((await client.beginEnrollment()).setupKey)
          })}>{busy ? 'Creating setup key...' : 'Create setup key'}</button>
        ))}
        {showCodeForm && (
          <form className="verification-form" onSubmit={submit}>
            {stage === 'recovery' && <p>After using a recovery code, enroll an authenticator again to regain access.</p>}
            {stage === 'regenerate' && <p>Regenerating codes invalidates your previous set.</p>}
            <label>{stage === 'recovery' ? 'Recovery code' : 'Six-digit code'}
              <input autoComplete={stage === 'recovery' ? 'off' : 'one-time-code'}
                inputMode={stage === 'recovery' ? 'text' : 'numeric'}
                pattern={stage === 'recovery' ? undefined : '[0-9]{6}'}
                required value={code} onChange={(event) => setCode(event.target.value)} />
            </label>
            <button type="submit" disabled={busy}>{busy ? 'Verifying...' : 'Continue'}</button>
          </form>
        )}
        {stage === 'mfa' && <button disabled={busy} type="button" onClick={() => changeStage('recovery')}>Use a recovery code</button>}
        {stage === 'recovery' && <button disabled={busy} type="button" onClick={() => changeStage('mfa')}>Use authenticator code</button>}
        {stage === 'codes' && <>
          <p>Save these ten single-use codes now. They are shown once.</p>
          <ol>{recoveryCodes.map((value) => <li key={value}><code>{value}</code></li>)}</ol>
          <button type="button" onClick={() => changeStage('authenticated')}>Continue to Verification Queue</button>
        </>}
        {stage === 'regenerate' && <button type="button" disabled={busy} onClick={() => changeStage('authenticated')}>Back to Verification Queue</button>}
        {(stage === 'mfa' || stage === 'enroll' || stage === 'recovery') &&
          <button type="button" disabled={busy} onClick={logout}>Cancel and sign out</button>}
        {stage === 'expired' && <button type="button" onClick={() => changeStage('login')}>Sign in again</button>}
      </section>
    </main>
  )
}
