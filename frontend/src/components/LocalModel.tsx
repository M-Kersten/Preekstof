import { useCallback, useEffect, useRef, useState } from 'react'
import { setupApi, type LocalState, type SetupState } from '../api'
import { announceHealthChange } from '../health'
import ProgressIndicator from './ProgressIndicator'

interface Props {
  onChange: (state: SetupState) => void
}

const say = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** What Ollama is doing on this computer, in one line. */
function programSays(local: LocalState): string {
  if (local.program === 'running') return 'Staat op deze computer en draait.'
  if (local.program === 'stopped') return 'Staat op deze computer. De app zet het aan wanneer het nodig is.'
  if (local.program === 'away') return 'Geeft geen antwoord. Zet het aan op de computer waar het op staat.'
  return local.canInstall
    ? 'Het gratis programma waar het model in draait. De app haalt het op bij ollama.com en start het. Het gaat voortaan mee aan met de computer.'
    : 'Het gratis programma waar het model in draait. Op Linux installeer je het zelf, met deze opdracht:'
}

function buttonSays(local: LocalState): string {
  if (local.program === 'missing') return 'Ollama en het model ophalen'
  return local.present ? 'Uitproberen en gebruiken' : 'Model ophalen'
}

/**
 * A model on this computer, step by step: is the computer up to it, is Ollama there, is the
 * model there. One button does whatever is still missing.
 *
 * It says first whether this computer can do it, because ten gigabytes later is too late.
 * And the model only takes over after it has answered once, so a church never finds out on
 * Sunday that it did not fit. All of that goes on when the window closes.
 */
export default function LocalModel({ onChange }: Props) {
  const [local, setLocal] = useState<LocalState | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const running = local?.job?.status === 'running'
  const was = useRef(false)

  const load = useCallback(() => setupApi.local().then(setLocal).catch((e) => setError(say(e))), [])
  useEffect(() => {
    void load()
  }, [load])

  // While it runs the bar has to move; when it stops, the rest of the app hears who reads now.
  useEffect(() => {
    if (was.current && !running) {
      setupApi.read().then(onChange).catch(() => undefined)
      announceHealthChange()
    }
    was.current = running
    if (!running) return
    const handle = setInterval(load, 1000)
    return () => clearInterval(handle)
  }, [running, load, onChange])

  const act = async (what: () => Promise<unknown>) => {
    setBusy(true)
    setError(null)
    try {
      await what()
      await load()
      onChange(await setupApi.read())
    } catch (e) {
      setError(say(e))
    } finally {
      setBusy(false)
    }
  }

  if (!local) return error ? <p className="wrong">{error}</p> : <p className="hint">Even kijken wat deze computer kan…</p>

  const { job } = local
  const possible = local.level !== 'no'
  const byHand = local.program === 'missing' && !local.canInstall
  const settled = local.using && local.present
  return (
    <div className="local">
      <div className={`key-now ${{ good: 'ok', slow: 'slow', no: 'bad' }[local.level]}`}>
        <span className="dot" />
        <span>{local.says}</span>
      </div>

      {(possible || local.using) && (
        <ol className="local-steps">
          <li className={local.program === 'running' ? 'done' : local.program === 'away' ? 'bad' : ''}>
            <strong>Ollama</strong>
            <span className="meta">{programSays(local)}</span>
            {byHand && <code>{local.command}</code>}
          </li>
          <li className={local.present ? 'done' : ''}>
            <strong>Het model {local.model}</strong>
            <span className="meta">
              {local.present
                ? 'Staat op deze computer.'
                : `Leest de preek door en kiest de stukken.${local.modelGb ? ` Het is ${local.modelGb} groot.` : ''}`}
            </span>
          </li>
          <li className={settled ? 'done' : ''}>
            <strong>Eén keer uitproberen</strong>
            <span className="meta">
              {settled
                ? 'Gelukt. Dit model zoekt voortaan de momenten, en er gaat geen tekst meer naar buiten.'
                : 'Geeft het model antwoord, dan zoekt het voortaan de momenten.'}
            </span>
          </li>
        </ol>
      )}

      {running && job && (
        <>
          <ProgressIndicator status={job} />
          <div className="local-acts">
            <button className="small" disabled={busy} onClick={() => act(setupApi.stopLocal)}>Stoppen</button>
            <span className="hint">Ga gerust verder in de app, het loopt intussen door.</span>
          </div>
        </>
      )}

      {!running && possible && !settled && (
        <div className="local-acts">
          {byHand
            ? <button disabled={busy} onClick={load}>Kijk opnieuw</button>
            : <button className="primary" disabled={busy} onClick={() => act(setupApi.prepareLocal)}>{buttonSays(local)}</button>}
          {local.needs && <span className="hint">Heeft {local.needs} schijfruimte nodig. Er is {local.free} vrij.</span>}
        </div>
      )}

      {!running && job?.status === 'cancelled' && !settled && (
        <p className="hint">
          Gestopt.{local.program !== 'missing' && ' Wat er van het model al binnen is blijft staan, dus straks gaat het daar verder.'}
        </p>
      )}
      {!running && job?.status === 'error' && !settled && <p className="wrong">{job.error}</p>}
      {error && <p className="wrong">{error}</p>}
    </div>
  )
}
