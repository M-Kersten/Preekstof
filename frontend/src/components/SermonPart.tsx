import { useRef, useState } from 'react'
import { serviceApi, type Service, type TimeRange } from '../api'
import { formatTime, parseTime } from '../subtitleLayout'
import Explain from './Explain'
import Option from './Option'

const SHORTEST = 60 // seconds; the app refuses less, so the buttons never ask for it
const BEFORE_END = 5 // seconds heard before the end when it is checked

interface Props {
  service: Service
  /** Open from the start: somebody asked to point out the sermon before anything is written out. */
  startOpen: boolean
  /** Whether a new recording waits here before it is written out. */
  wait: boolean
  onWait: (wait: boolean) => void
  onChange: (service: Service) => void
  onError: (e: unknown) => void
}

const minutes = (seconds: number) => Math.max(1, Math.round(seconds / 60))
const same = (a: TimeRange | null, b: TimeRange | null) =>
  a === b || (a !== null && b !== null && Math.abs(a.start - b.start) < 0.05 && Math.abs(a.end - b.end) < 0.05)

/**
 * Where the sermon sits in the recording, so only that part is written out.
 *
 * Writing out is the long wait, and nothing outside the sermon becomes a clip. A volunteer
 * found that out for himself and cut the sermon loose in another program first; this is the
 * same thing without the other program, and the clips are still cut from the recording as
 * it came in.
 *
 * It has a player of its own. The one further down only exists once there is a text, and
 * this is for before that.
 */
export default function SermonPart({ service, startOpen, wait, onWait, onChange, onError }: Props) {
  const [open, setOpen] = useState(startOpen)
  const video = useRef<HTMLVideoElement>(null)
  const stopAt = useRef<number | null>(null)
  const total = service.sourceInfo?.duration ?? 0
  const from = service.part?.start ?? 0
  const to = service.part?.end ?? total
  const [text, setText] = useState({ from: formatTime(from), to: formatTime(to) })
  const [shown, setShown] = useState({ from, to })
  if (shown.from !== from || shown.to !== to) {
    setShown({ from, to })
    setText({ from: formatTime(from), to: formatTime(to) })
  }

  const save = (start: number, end: number) => {
    serviceApi.setPart(service.id, { start, end }).then(onChange).catch(onError)
  }
  // A begin that lands past the end makes the end the end of the recording again, and the
  // other way round. Two clicks in the wrong order should not need a third to undo.
  const begin = (at: number) => {
    const start = Math.max(0, Math.min(at, total - SHORTEST))
    save(start, to - start < SHORTEST ? total : to)
  }
  const finish = (at: number) => {
    const end = Math.min(total, Math.max(at, SHORTEST))
    save(end - from < SHORTEST ? 0 : from, end)
  }
  const typed = (edge: 'from' | 'to') => {
    const parsed = parseTime(text[edge])
    if (parsed === null) setText({ from: formatTime(from), to: formatTime(to) })
    else if (edge === 'from' && Math.abs(parsed - from) > 0.05) begin(parsed)
    else if (edge === 'to' && Math.abs(parsed - to) > 0.05) finish(parsed)
  }

  const now = () => video.current?.currentTime ?? 0
  const skip = (by: number) => {
    const v = video.current
    if (!v) return
    stopAt.current = null
    v.currentTime = Math.max(0, Math.min(total, v.currentTime + by))
  }
  const play = (at: number, until: number | null) => {
    const v = video.current
    if (!v) return
    stopAt.current = until
    v.currentTime = Math.max(0, at)
    void v.play().catch(() => undefined)
  }

  const part = service.part
  const heard = service.transcript ? service.heard : null
  const span = (r: TimeRange) => `${formatTime(r.start)} tot ${formatTime(r.end)}`
  const tells = part
    ? `van ${span(part)}, ${minutes(part.end - part.start)} van de ${minutes(total)} minuten`
    : 'nu wordt de hele opname uitgeschreven'
  // The text on disk is of another part than the one asked for: say what makes it count.
  const stale = Boolean(service.transcript) && !same(part, service.heard)

  return (
    <details className="sermon-part" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <strong>Alleen de preek uitschrijven</strong>
        <span className="meta"> · {tells}</span>
      </summary>
      {open && (
        <div className="body">
          <div className="hint">
            <span className="says">
              Zoek in de speler waar de preek begint en klik op <strong>Preek begint hier</strong>.
              Doe hetzelfde voor het einde.
            </span>
            <Explain>
              Uitschrijven is het langste wachten, en buiten de preek zit zelden een clip. De
              computer luistert dan alleen naar het deel dat je aanwijst.
            </Explain>
          </div>
          <div className="player">
            <video
              ref={video}
              src={serviceApi.sourceUrl(service.id)}
              preload="metadata"
              playsInline
              controls
              onTimeUpdate={(e) => {
                if (stopAt.current !== null && e.currentTarget.currentTime >= stopAt.current) {
                  e.currentTarget.pause()
                  stopAt.current = null
                }
              }}
            />
          </div>
          <div className="row skips">
            <span className="meta">Verspringen</span>
            <button className="small" onClick={() => skip(-300)}>−5 min</button>
            <button className="small" onClick={() => skip(-30)}>−30 s</button>
            <button className="small" onClick={() => skip(30)}>+30 s</button>
            <button className="small" onClick={() => skip(300)}>+5 min</button>
          </div>
          <div className="row">
            <span className="which">Begin</span>
            <input value={text.from} onChange={(e) => setText({ ...text, from: e.target.value })} onBlur={() => typed('from')}
                   onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                   title="minuten:seconden" aria-label="Begin van de preek" />
            <button className="small" onClick={() => begin(now())}>Preek begint hier</button>
            <button className="small bare" onClick={() => play(from, null)}>Luister</button>
          </div>
          <div className="row">
            <span className="which">Einde</span>
            <input value={text.to} onChange={(e) => setText({ ...text, to: e.target.value })} onBlur={() => typed('to')}
                   onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                   title="minuten:seconden" aria-label="Einde van de preek" />
            <button className="small" onClick={() => finish(now())}>Preek eindigt hier</button>
            <button className="small bare" onClick={() => play(to - BEFORE_END, to)}>Luister</button>
          </div>
          <p className="meta">
            {part
              ? `Uitgeschreven wordt ${minutes(part.end - part.start)} van de ${minutes(total)} minuten.`
              : 'Nog niets aangewezen: de hele opname wordt uitgeschreven.'}
            {part && (
              <>
                {' '}
                <button className="bare small" onClick={() => serviceApi.setPart(service.id, null).then(onChange).catch(onError)}>
                  Toch de hele opname
                </button>
              </>
            )}
          </p>
          {stale && (
            <p className="hint">
              {heard
                ? `De tekst die er nu staat is van ${span(heard)}.`
                : 'De tekst die er nu staat is van de hele opname.'}
              {' '}Klik op <strong>Opnieuw uitschrijven</strong> om dit deel te nemen. Clips die je al maakte blijven staan.
            </p>
          )}
          <Option
            checked={wait}
            onChange={onWait}
            title="Voortaan eerst hierop wachten"
            says="Een nieuwe opname wordt dan pas uitgeschreven als je de preek hebt aangewezen."
          />
        </div>
      )}
    </details>
  )
}
