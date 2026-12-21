import { useEffect, useRef, useState } from 'react'
import { api, type Health, type UpdateState } from '../api'
import { onHealthChange } from '../health'
import Report from './Report'
import UpdateRow from './UpdateRow'

interface Props {
  onProve: () => void
  /** To the window where Claude or a model on this computer is chosen. */
  onReader: () => void
  /** The one thing missing is a key, which can be filled in there. */
  needsKey: boolean
}

/** Shows whether the app has everything it needs. A red dot when something is not. */
export default function SystemCheck({ onProve, onReader, needsKey }: Props) {
  const [report, setReport] = useState<Health | null>(null)
  const [update, setUpdate] = useState<UpdateState | null>(null)
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  // Clicking anywhere else closes the panel.
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  useEffect(() => {
    let alive = true
    const load = () =>
      api
        .health()
        // It no longer opens by itself. Opening on every start covered the page with a
        // list of green rows around the one red one, and the red dot on the button says
        // the same thing without getting in the way.
        .then((r) => alive && setReport(r))
        .catch(() => alive && setReport(null))
    load()
    api.update().then((u) => alive && setUpdate(u)).catch(() => undefined)
    const handle = setInterval(load, 60000)
    const stop = onHealthChange(load)
    return () => {
      alive = false
      clearInterval(handle)
      stop()
    }
  }, [])

  if (!report) return null

  const failing = report.checks.filter((c) => !c.ok)
  const fresh = Boolean(update && (update.newer || update.staged))
  return (
    <div className="syscheck" ref={box}>
      <button className={`bare pill ${report.ok ? 'ok' : 'bad'}`} onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="dot" />
        {report.ok ? 'Alles gereed' : failing.length === 1 ? '1 punt nog niet in orde' : `${failing.length} punten nog niet in orde`}
        {fresh && <span className="fresh">nieuwe versie</span>}
      </button>
      {open && (
        <ul className="syscheck-list">
          {report.checks.map((c) => (
            <li key={c.name} className={c.ok ? 'ok' : 'bad'}>
              <span className="dot" />
              <strong>{c.name}</strong>
              <span>{c.detail}</span>
              {/* Saying where the key goes is half the help; the other half is the door. */}
              {!c.ok && c.name === 'Momenten zoeken' && (
                <button className="small" onClick={() => { setOpen(false); onReader() }}>
                  {needsKey ? 'Sleutel invullen' : 'Instellen'}
                </button>
              )}
            </li>
          ))}
          {/* The first question on every support call, in the panel somebody already opens
              when something is wrong. Next to it, the thing to send along: a volunteer who
              has got this far has already been told something is not right. */}
          {/* Every row above says whether a file is where it should be. None of them says
              whether the work runs, and that is a different question with a worse answer. */}
          <li className="syscheck-prove whole-row">
            <span className="dot" />
            <div>
              <strong>Doe de proef</strong>
              <span className="meta">Tien seconden door de hele molen, zodat je het weet voordat het telt.</span>
            </div>
            <button className="small stretch" onClick={() => { setOpen(false); onProve() }}>Starten</button>
          </li>
          {update && fresh && <UpdateRow state={update} onChange={setUpdate} />}
          <li className="syscheck-version">
            <span>Preekstof {report.version}</span>
            <Report trouble={failing.length
              ? `Gemeld vanuit het gereedheidspaneel. Niet in orde: ${failing.map((c) => c.name).join(', ')}.`
              : 'Gemeld vanuit het gereedheidspaneel, terwijl alle controles op groen stonden.'} />
          </li>
        </ul>
      )}
    </div>
  )
}
