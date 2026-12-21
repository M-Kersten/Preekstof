import { useState } from 'react'
import type { ClipCandidate, ProcessedClip } from '../api'
import { formatTime } from '../subtitleLayout'
import { type Made, type Version, byFragment } from '../versions'

interface Props {
  clips: ProcessedClip[]
  candidates: ClipCandidate[]
  disabled: boolean
  /** Clips made in the run that just ended, marked so they are found at a glance. */
  fresh: Set<string>
  onOpen: (projectId: string) => void
  onRemove: (version: Version, title: string) => void
}

const length = (v: Version) => `${Math.round(v.end - v.start)} s`

/**
 * The clips made from this service, one card per fragment, in the order they come in the
 * service. They used to sit folded into the bar at the bottom of the page, and somebody who
 * had just made three clips saw one line saying so and had to know to open it.
 */
export default function MadeClips({ clips, candidates, disabled, fresh, onOpen, onRemove }: Props) {
  const made = byFragment(clips, candidates)
  if (made.length === 0) return null
  return (
    <ul className="made-grid" aria-label="Clips van deze dienst">
      {made.map((fragment) => (
        <Fragment
          key={fragment.key}
          fragment={fragment}
          isNew={fresh.has(fragment.versions[0].projectId)}
          disabled={disabled}
          onOpen={onOpen}
          onRemove={onRemove}
        />
      ))}
    </ul>
  )
}

function Fragment({ fragment, isNew, disabled, onOpen, onRemove }: {
  fragment: Made
  isNew: boolean
  disabled: boolean
  onOpen: (projectId: string) => void
  onRemove: (version: Version, title: string) => void
}) {
  const [older, setOlder] = useState(false)
  const [latest, ...before] = fragment.versions
  return (
    <li className={`made-card ${isNew ? 'fresh' : ''}`}>
      <div className="made-top">
        {isNew && <span className="new">Net gemaakt</span>}
        <strong className="made-title">{fragment.title}</strong>
        <span className="meta">
          <span className="tc">{formatTime(latest.start)} – {formatTime(latest.end)}</span> · {length(latest)}
        </span>
      </div>
      <div className="made-acts">
        <button className="primary small" onClick={() => onOpen(latest.projectId)}>Bewerken →</button>
        {before.length > 0 && (
          <button className="bare small" aria-expanded={older} onClick={() => setOlder(!older)}>
            {fragment.versions.length} versies {older ? '▴' : '▾'}
          </button>
        )}
      </div>
      {/* Every version, the newest too: a new cut that came out worse is thrown away here. */}
      {older && (
        <ul className="made-older">
          {fragment.versions.map((v) => (
            <li key={v.projectId}>
              <span className="which">
                {v.latest ? 'Nieuwste' : `Versie ${v.number}`}
                <span className="tc">{formatTime(v.start)} – {formatTime(v.end)}</span>
                {v.copy && <span className="copy">zelfde begin en einde</span>}
              </span>
              <span className="older-acts">
                <button className="bare small" disabled={disabled} title="Deze versie weggooien"
                        onClick={() => onRemove(v, fragment.title)}>
                  Weghalen
                </button>
                <button className="small" onClick={() => onOpen(v.projectId)}>Openen</button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}
