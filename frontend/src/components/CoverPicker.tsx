import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type CoverState } from '../api'
import { formatTime } from '../subtitleLayout'

interface Props {
  projectId: string
  /** Frames a second of the recording, so "one frame on" is one frame. */
  fps: number
  /** A video is being made right now: the looking waits, so the two do not share the processor. */
  rendering: boolean
}

const near = (a: number, b: number) => Math.abs(a - b) < 0.02

/**
 * The still that stands in front of the clip before it plays.
 *
 * Every platform lets you pick a frame out of the video, and that frame is soft: it comes out
 * of the compressed video, wherever the slider stopped. Here the app has looked through the
 * clip for the moments where the speaker is sharpest, and the picture is cut from the
 * recording itself. One click takes a proposal; any other moment can be looked up by hand.
 */
export default function CoverPicker({ projectId, fps, rendering }: Props) {
  const [cover, setCover] = useState<CoverState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [taking, setTaking] = useState<number | null>(null)
  const [own, setOwn] = useState(0)
  const [looked, setLooked] = useState<number | null>(null)
  const [byHand, setByHand] = useState(false)
  const frame = 1 / (fps > 0 ? fps : 25)
  const asked = useRef(false)

  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e))
  const load = useCallback(() => api.cover(projectId).then(setCover).catch(fail), [projectId])

  useEffect(() => {
    void load()
  }, [load])

  // Proposals are looked for once, without being asked, as soon as nothing else is being made.
  // After the frame of the clip has been moved the old ones are gone, and this runs again.
  const looking = cover?.job?.status === 'running'
  const nothingYet = cover !== null && cover.canMake && cover.options.length === 0 && cover.job === null
  useEffect(() => {
    if (!nothingYet || rendering || asked.current) return
    asked.current = true
    api.findCover(projectId).then(setCover).catch(fail)
  }, [nothingYet, rendering, projectId])

  useEffect(() => {
    if (!looking) return
    const handle = setInterval(() => void load(), 700)
    return () => clearInterval(handle)
  }, [looking, load])

  // The picture of a moment chosen by hand, a moment after the slider stops moving.
  useEffect(() => {
    const handle = setTimeout(() => setLooked(own), 250)
    return () => clearTimeout(handle)
  }, [own])

  const take = (at: number) => {
    setError(null)
    setTaking(at)
    api.chooseCover(projectId, at).then(setCover).catch(fail).finally(() => setTaking(null))
  }

  const again = () => {
    setError(null)
    api.findCover(projectId).then(setCover).catch(fail)
  }

  if (!cover) return null
  const chosen = cover.chosen
  const stamp = chosen?.madeAt ?? ''

  return (
    <section className="cover">
      <h3>Omslag</h3>
      <p className="hint">
        Het stilstaande beeld dat mensen zien voordat de video speelt. Dit zijn de momenten waarop de spreker het
        scherpst in beeld is, uit de opname zelf en zonder ondertitel eroverheen.
      </p>
      {error && <div className="error">{error}</div>}
      {!cover.canMake && !chosen && (
        <p className="hint">De opname van deze clip is opgeruimd, dus er kan geen omslag meer van gemaakt worden.</p>
      )}
      {looking && (
        <div className="post-writing">
          <div className="progress busy"><div className="bar"><div style={{ width: `${Math.round((cover.job?.progress ?? 0) * 100)}%` }} /></div></div>
          <p className="meta">{cover.job?.message || 'De clip wordt doorgekeken'}. Dat duurt een paar tellen.</p>
        </div>
      )}
      {cover.job?.status === 'error' && (
        <p className="hint">
          {cover.job.error ?? 'Het zoeken naar een omslag is mislukt.'}{' '}
          <button className="bare small" onClick={again}>Opnieuw proberen</button>
        </p>
      )}
      {nothingYet && rendering && <p className="hint">De voorstellen komen zodra de video klaar is.</p>}

      {cover.options.length > 0 && (
        <div className="cover-options">
          {cover.options.map((option, n) => {
            const on = chosen !== null && near(chosen.at, option.at)
            return (
              <button key={`${n}-${option.at}`} className={`cover-option ${on ? 'on' : ''}`}
                      disabled={taking !== null || !cover.canMake} onClick={() => take(option.at)}
                      title={`Neem het beeld van ${formatTime(option.at)} als omslag`} aria-pressed={on}>
                <img src={api.coverOptionUrl(projectId, n, option.at)} alt={`Beeld op ${formatTime(option.at)}`} loading="lazy" />
                <span className="tc">{taking !== null && near(taking, option.at) ? 'Bezig…' : formatTime(option.at)}</span>
              </button>
            )
          })}
        </div>
      )}

      {chosen && (
        <div className="cover-made">
          <span>
            <strong>Gekozen:</strong> het beeld op {formatTime(chosen.at)}
          </span>
          <span className="cover-files">
            {chosen.shapes.map((shape) => (
              <a key={shape.key} className="button small" href={api.coverFileUrl(projectId, shape.key, stamp)} download>
                Download {shape.ratio}
              </a>
            ))}
          </span>
          {chosen.stale && (
            <p className="stale">
              Gemaakt vóór je het beeldkader, het logo of de kleur van de clip veranderde.{' '}
              <button className="bare small" disabled={taking !== null || !cover.canMake} onClick={() => take(chosen.at)}>
                Opnieuw maken
              </button>
            </p>
          )}
          <p className="hint">Bij het plaatsen kies je dit bestand als omslag of thumbnail, in plaats van een moment uit de video.</p>
        </div>
      )}

      {cover.canMake && cover.duration > 0 && (
        <details className="post-lines cover-own" open={byHand} onToggle={(e) => setByHand(e.currentTarget.open)}>
          <summary>Zelf een moment kiezen</summary>
          {byHand && (
          <div className="cover-own-body">
            {looked !== null && (
              <img src={api.coverLookUrl(projectId, looked)} alt={`Beeld op ${formatTime(looked)}`} />
            )}
            <div>
              <label htmlFor="cover-at">Moment in de clip: <span className="tc">{formatTime(own)}</span></label>
              <input id="cover-at" type="range" min={0} max={Math.max(0, cover.duration - frame)} step={frame} value={own}
                     onChange={(e) => setOwn(Number(e.target.value))} />
              <div className="row">
                <button className="small" onClick={() => setOwn(Math.max(0, own - frame))} title="Eén beeld terug">‹ beeld</button>
                <button className="small" onClick={() => setOwn(Math.min(cover.duration - frame, own + frame))} title="Eén beeld verder">beeld ›</button>
                <button className="small primary" disabled={taking !== null} onClick={() => take(own)}>
                  {taking !== null && near(taking, own) ? 'Bezig…' : 'Dit moment nemen'}
                </button>
              </div>
              <p className="hint">Het beeld hiernaast is klein; de omslag zelf wordt op volle grootte gemaakt.</p>
            </div>
          </div>
          )}
        </details>
      )}
    </section>
  )
}
