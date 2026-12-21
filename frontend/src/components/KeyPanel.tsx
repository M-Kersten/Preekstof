import { useState } from 'react'
import { ApiError, setupApi, type SetupState } from '../api'
import { announceHealthChange } from '../health'
import { CONTACT, keyRequest } from '../keyRequest'
import Sheet from './Sheet'

interface Props {
  state: SetupState
  onChange: (state: SetupState) => void
  onClose: () => void
}

/**
 * Where the key goes after the welcome.
 *
 * A church that picked "Doe ik later" gets its key by mail a few days on. Before this, the
 * only way to paste it was to walk through the whole welcome again, and the readiness check
 * sent them to config.env in Notepad.
 */
export default function KeyPanel({ state, onChange, onClose }: Props) {
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<'saved' | 'dropped' | null>(null)

  const run = async (what: () => Promise<SetupState>, after: 'saved' | 'dropped') => {
    setBusy(true)
    setError(null)
    setDone(null)
    try {
      onChange(await what())
      setDone(after)
      setKey('')
      announceHealthChange()
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const save = () => key.trim() && run(() => setupApi.saveKey(key.trim()), 'saved')
  const drop = () => {
    if (!window.confirm('De sleutel van deze computer halen? Momenten zoeken lukt dan pas weer met een nieuwe.')) return
    void run(() => setupApi.dropKey(), 'dropped')
  }

  return (
    <Sheet
      title="Sleutel van Claude"
      intro="Claude leest de preek door en zoekt de stukken die op zichzelf staan. Uitschrijven en knippen gebeurt op deze computer en heeft geen sleutel nodig."
      onClose={onClose}
    >
      <div className={`key-now ${state.hasKey ? 'ok' : 'bad'}`}>
        <span className="dot" />
        {state.hasKey ? (
          <span>Er staat een sleutel op deze computer. Een nieuwe hieronder komt in de plaats van de oude.</span>
        ) : (
          <span>
            Er staat nog geen sleutel. Diensten worden wel uitgeschreven en je kunt zelf een stuk
            uitknippen, alleen zoekt niemand de momenten voor je.
          </span>
        )}
      </div>

      <div className="key-form">
        <label htmlFor="newkey">{state.hasKey ? 'Nieuwe sleutel' : 'Plak je sleutel hier'}</label>
        <div className="beside">
          <input
            id="newkey"
            type="password"
            value={key}
            autoComplete="off"
            spellCheck={false}
            placeholder="sk-ant-..."
            onChange={(e) => {
              setKey(e.target.value)
              setDone(null)
            }}
            onKeyDown={(e) => e.key === 'Enter' && save()}
          />
          <button className="primary" disabled={busy || !key.trim()} onClick={save}>
            {busy ? 'Even proberen…' : 'Uitproberen en bewaren'}
          </button>
        </div>
        {error && <p className="wrong">{error}</p>}
        {done === 'saved' && <p className="good">Bewaard. Claude gaf antwoord, dus hij doet het.</p>}
        {done === 'dropped' && <p className="meta">De sleutel is van deze computer gehaald.</p>}
      </div>

      <div className="key-more">
        <p className="hint">
          Zelf een sleutel maken kan op{' '}
          <a href="https://console.anthropic.com/" target="_blank" rel="noreferrer">console.anthropic.com</a>:
          account aanmaken, wat tegoed erop, dan API keys. Reken op drie cent per dienst.
        </p>
        <p className="hint">
          Liever geen account? <a href={keyRequest(state.version)} target="_blank" rel="noreferrer">Vraag er een aan</a>{' '}
          uit het potje voor kerken, of mail naar {CONTACT}.
        </p>
        {state.hasKey && (
          <button className="quiet small" disabled={busy} onClick={drop}>Sleutel van deze computer halen</button>
        )}
      </div>
    </Sheet>
  )
}
