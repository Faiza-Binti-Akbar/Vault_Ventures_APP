import { useRef, useState, type FormEvent } from 'react'
import { reasonError } from './verification-client'
import { AdminReadError } from './admin-read-client'

export default function AdminAction({ label, consequence, act, onConflict, onSaving }: {
  label: string
  consequence: string
  act: (reason: string) => Promise<void>
  onConflict?: () => void
  onSaving: (saving: boolean) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const validation = reasonError(reason)
    setError(validation)
    if (validation) return
    setBusy(true)
    onSaving(true)
    try {
      await act(reason.trim())
      dialog.current?.close()
      setReason('')
    } catch (failure) {
      if (failure instanceof AdminReadError && failure.status === 409 && onConflict) {
        dialog.current?.close()
        onConflict()
      } else setError(failure instanceof Error ? failure.message : 'Action could not be completed.')
    } finally {
      setBusy(false)
      onSaving(false)
    }
  }

  return <>
    <button className="workspace-button" type="button" disabled={busy} onClick={() => {
      setError('')
      setReason('')
      dialog.current?.showModal()
    }}>{label}</button>
    <dialog className="workspace-dialog" aria-label={label} ref={dialog} onCancel={(event) => {
      if (busy) event.preventDefault()
    }}>
      <h3>{label}</h3>
      <p>{consequence}</p>
      <form className="verification-form" onSubmit={submit} noValidate>
        <label>Reason<textarea value={reason} rows={3} disabled={busy} onChange={(event) => setReason(event.target.value)} /></label>
        {error && <p className="workspace-alert workspace-alert-error" role="alert">{error}</p>}
        <div className="verification-actions">
          <button className="workspace-button" type="button" disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button>
          <button className="workspace-button workspace-button-primary" type="submit" disabled={busy}>{busy ? 'Saving...' : 'Confirm'}</button>
        </div>
      </form>
    </dialog>
  </>
}
