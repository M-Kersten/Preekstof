import { useState } from 'react'
import { setupApi, type SetupState } from '../api'
import { announceHealthChange } from '../health'
import { CONTACT, keyRequest } from '../keyRequest'
import LocalModel from './LocalModel'
import ReaderChoice, { type Reader } from './ReaderChoice'
import Sheet from './Sheet'

interface Props {
  state: SetupState
  onChange: (state: SetupState) => void
  onClose: () => void
}

/**
 * Who reads the sermon for the moments in it: Claude, with a key, or a model on this computer.
 *
 * Picking one here only shows what it takes. Claude takes over when a key has answered, and
 * the model when the model has, so looking around in this window never leaves a church
 * without either.
 */
export default function ReaderPanel({ state, onChange, onClose }: Props) {
  const now: Reader = state.provider === 'ollama' ? 'ollama' : 'anthropic'
  const [picked, setPicked] = useState<Reader>(state.preparing ? 'ollama' : now)
  const works = now === 'ollama' || state.claudeKey

  return (
    <Sheet
      title="Momenten zoeken"
      intro="Iemand leest de preek door en zoekt de stukken die op zichzelf staan. Uitschrijven en knippen gebeurt altijd op deze computer."
      onClose={onClose}
    >
      <ReaderChoice picked={picked} onPick={setPicked} now={works ? now : undefined} />
      {picked === 'ollama'
        ? <LocalModel onChange={onChange} />
        : <ClaudeKey state={state} onChange={onChange} />}
    </Sheet>
  )
}

/**
 * Where the key goes after the welcome.
 *
 * A church that picked "Doe ik later" gets its key by mail a few days on. Before this, the
 * only way to paste it was to walk through the whole welcome again, and the readiness check
 * sent them to config.env in Notepad.
 */
function ClaudeKey({ state, onChange }: Omit<Props, 'onClose'>) {
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const away = state.provider === 'ollama'

  const run = async (what: () => Promise<SetupState>, after: string) => {
    setBusy(true)
    setError(null)
    setDone(null)
    try {
      onChange(await what())
      setDone(after)
      setKey('')
      announceHealthChange()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const save = () => key.trim() && run(
    () => setupApi.saveKey(key.trim()), 'Bewaard. Claude gaf antwoord en zoekt voortaan de momenten.')
  const drop = () => {
    const after = away ? '' : ' Momenten zoeken lukt dan pas weer met een nieuwe.'
    if (!window.confirm(`De sleutel van deze computer halen?${after}`)) return
    void run(() => setupApi.dropKey(), 'De sleutel is van deze computer gehaald.')
  }

  return (
    <>
      <div className={`key-now ${state.claudeKey ? 'ok' : away ? 'slow' : 'bad'}`}>
        <span className="dot" />
        {state.claudeKey ? (
          <span>
            {away
              ? 'Er staat nog een sleutel op deze computer.'
              : 'Er staat een sleutel op deze computer. Een nieuwe hieronder komt in de plaats van de oude.'}
          </span>
        ) : (
          <span>
            {away
              ? 'Er staat geen sleutel op deze computer. Zodra je er een invult, neemt Claude het over.'
              : 'Er staat nog geen sleutel. Diensten worden wel uitgeschreven en je kunt zelf een stuk uitknippen, alleen zoekt niemand de momenten voor je.'}
          </span>
        )}
        {away && state.claudeKey && (
          <button className="small primary" disabled={busy}
                  onClick={() => run(setupApi.backToClaude, 'Claude zoekt voortaan de momenten.')}>
            Claude weer gebruiken
          </button>
        )}
      </div>

      <div className="key-form">
        <label htmlFor="newkey">{state.claudeKey ? 'Nieuwe sleutel' : 'Plak je sleutel hier'}</label>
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
        {done && <p className="good">{done}</p>}
      </div>

      <div className="key-more">
        <p className="hint">
          Zelf een sleutel maken kan op{' '}
          <a href="https://console.anthropic.com/" target="_blank" rel="noreferrer">console.anthropic.com</a>:
          account aanmaken, wat tegoed erop, dan API keys.
        </p>
        <p className="hint">
          Liever geen account? <a href={keyRequest(state.version)} target="_blank" rel="noreferrer">Vraag er een aan</a>{' '}
          uit het potje voor kerken, of mail naar {CONTACT}.
        </p>
        {state.claudeKey && (
          <button className="quiet small" disabled={busy} onClick={drop}>Sleutel van deze computer halen</button>
        )}
      </div>
    </>
  )
}
