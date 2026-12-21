import { useState } from 'react'
import type { ClipCandidate, ProcessedClip } from '../api'
import { type Made, type Version, byFragment } from '../versions'

interface Props {
  /** Where the recording plays from, for a frame of each clip; null when it is gone. */
  source: string | null
  clips: ProcessedClip[]
  candidates: ClipCandidate[]
  disabled: boolean
  /** Clips made in the run that just ended, marked so they are found at a glance. */
  fresh: Set<string>
  onOpen: (projectId: string) => void
  onRemove: (version: Version, title: string) => void
}

/** Minutes and seconds, the way the timeline above writes them. */
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const span = (v: Version) => `${clock(v.start)} – ${clock(v.end)}`
const length = (v: Version) => `${Math.round(v.end - v.start)} sec`
// A little way in: the very first frame of a cut is often somebody mid-blink.
const frameAt = (v: Version) => v.start + Math.min(3, (v.end - v.start) / 3)

/**
 * The clips made from this service, a row per fragment, in the order they come in the
 * service and numbered like the fragments above. They used to sit folded into the bar at
 * the bottom of the page, and somebody who had just made three clips saw one line saying
 * so and had to know to open it.
 *
 * A whole row opens its clip, not only the button at the end of it: the title, the frame
 * and the empty space between them are where people click.
 */
export default function MadeClips({ source, clips, candidates, disabled, fresh, onOpen, onRemove }: Props) {
  const [versionsOf, setVersionsOf] = useState<string | null>(null)
  const made = byFragment(clips, candidates)
  if (made.length === 0) return null
  return (
    <ul className="made-rows" aria-label="Clips van deze dienst">
      {made.map((fragment) => {
        const latest = fragment.versions[0]
        const count = fragment.versions.length
        const isNew = fresh.has(latest.projectId)
        const index = candidates.findIndex((c) => c.id === fragment.key)
        const open = versionsOf === fragment.key
        return (
          <li key={fragment.key} className={`made-row${isNew ? ' fresh' : ''}`}>
            <div className="row-top whole-row">
              <span className="no" aria-hidden="true">{index >= 0 ? String(index + 1).padStart(2, '0') : '·'}</span>
              <Frame source={source} at={frameAt(latest)} />
              <div className="row-main">
                {/* Stretched over the whole row; the versions button sits on top of it. */}
                <button className="row-open stretch" aria-label={`${fragment.title}, bewerken`}
                        onClick={() => onOpen(latest.projectId)}>
                  <strong className="made-title">{fragment.title}</strong>
                </button>
                <span className="meta">
                  {isNew && <span className="new">Net gemaakt</span>}
                  <span className="tc">{span(latest)}</span> · {length(latest)}
                </span>
              </div>
              <div className="row-acts">
                {count > 1 && (
                  <button className="bare small row-versions" aria-expanded={open}
                          onClick={() => setVersionsOf(open ? null : fragment.key)}>
                    {count} versies {open ? '▴' : '▾'}
                  </button>
                )}
                <span className="row-go" aria-hidden="true">Bewerken →</span>
              </div>
            </div>
            {open && <Versions fragment={fragment} disabled={disabled} onOpen={onOpen} onRemove={onRemove} />}
          </li>
        )
      })}
    </ul>
  )
}

/** A still of the clip, cut from the recording by the browser itself. */
function Frame({ source, at }: { source: string | null; at: number }) {
  const [failed, setFailed] = useState(false)
  return (
    <span className={`made-frame${!source || failed ? ' blank' : ''}`} aria-hidden="true">
      {source && !failed && (
        <video src={`${source}#t=${at.toFixed(1)}`} preload="metadata" muted playsInline tabIndex={-1}
               onError={() => setFailed(true)} />
      )}
    </span>
  )
}

/**
 * Every version of one fragment, the newest too: a new cut that came out worse is thrown
 * away here. A row opens its version; throwing it away is the one small button in it.
 */
function Versions({ fragment, disabled, onOpen, onRemove }: {
  fragment: Made
  disabled: boolean
  onOpen: (projectId: string) => void
  onRemove: (version: Version, title: string) => void
}) {
  return (
    <ul className="made-older">
      {fragment.versions.map((v) => {
        const name = v.latest ? 'Nieuwste' : `Versie ${v.number}`
        return (
          <li key={v.projectId} className="whole-row">
            <button className="row-open stretch" aria-label={`${name} openen`} onClick={() => onOpen(v.projectId)}>
              <span className="which">
                {name}
                <span className="tc">{span(v)}{v.copy && <span className="copy"> · zelfde begin en einde</span>}</span>
              </span>
            </button>
            <span className="older-acts">
              <button className="bare small" disabled={disabled} title="Deze versie weggooien"
                      onClick={() => onRemove(v, fragment.title)}>
                Weghalen
              </button>
              <span className="row-go quiet" aria-hidden="true">Openen</span>
            </span>
          </li>
        )
      })}
    </ul>
  )
}
