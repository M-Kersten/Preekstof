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

type Layout = 'galerij' | 'lijst' | 'uitgelicht'

/** Minutes and seconds, the way the timeline above writes them. */
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const span = (v: Version) => `${clock(v.start)} – ${clock(v.end)}`
const length = (v: Version) => `${Math.round(v.end - v.start)} sec`
// A little way in: the very first frame of a cut is often somebody mid-blink.
const frameAt = (v: Version) => v.start + Math.min(3, (v.end - v.start) / 3)

/**
 * The clips made from this service, one per fragment, in the order they come in the
 * service. They used to sit folded into the bar at the bottom of the page, and somebody who
 * had just made three clips saw one line saying so and had to know to open it.
 */
export default function MadeClips(props: Props) {
  const made = byFragment(props.clips, props.candidates)
  if (made.length === 0) return null
  // Three ways to lay this out, side by side until one is chosen.
  const layout = (localStorage.getItem('preekstof.madeLayout') as Layout | null) ?? 'galerij'
  if (layout === 'lijst') return <Rows made={made} {...props} />
  if (layout === 'uitgelicht') return <Featured made={made} {...props} />
  return <Gallery made={made} {...props} />
}

type Shown = Props & { made: Made[] }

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

/** Every version of one fragment, the newest too: a new cut that came out worse is thrown away here. */
function Versions({ fragment, disabled, onOpen, onRemove }: {
  fragment: Made
  disabled: boolean
  onOpen: (projectId: string) => void
  onRemove: (version: Version, title: string) => void
}) {
  return (
    <ul className="made-older">
      {fragment.versions.map((v) => (
        <li key={v.projectId}>
          <span className="which">
            {v.latest ? 'Nieuwste' : `Versie ${v.number}`}
            <span className="tc">{span(v)}{v.copy && <span className="copy"> · zelfde begin en einde</span>}</span>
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
  )
}

/* --- A: upright tiles, the way the clips will be seen on a phone ---------------------- */

function Gallery({ made, source, fresh, disabled, onOpen, onRemove }: Shown) {
  const [versionsOf, setVersionsOf] = useState<string | null>(null)
  const opened = made.find((f) => f.key === versionsOf)
  return (
    <>
      <ul className="made-reels" aria-label="Clips van deze dienst">
        {made.map((fragment) => {
          const latest = fragment.versions[0]
          const count = fragment.versions.length
          const isNew = fresh.has(latest.projectId)
          return (
            <li key={fragment.key} className={`made-reel${isNew ? ' fresh' : ''}`}>
              <button className="reel-open" onClick={() => onOpen(latest.projectId)}
                      aria-label={`${fragment.title} bewerken`}>
                <Frame source={source} at={frameAt(latest)} />
                {isNew && <span className="reel-new">Net gemaakt</span>}
                <span className="reel-len">{length(latest)}</span>
                <span className="reel-go">Bewerken →</span>
              </button>
              <strong className="made-title">{fragment.title}</strong>
              <span className="meta">
                {span(latest)}
                {count > 1 && (
                  <>
                    {' · '}
                    <button className="link" aria-expanded={versionsOf === fragment.key}
                            onClick={() => setVersionsOf(versionsOf === fragment.key ? null : fragment.key)}>
                      {count} versies
                    </button>
                  </>
                )}
              </span>
            </li>
          )
        })}
      </ul>
      {opened && (
        <div className="made-versions">
          <header>
            <strong>{opened.versions.length} versies van “{opened.title}”</strong>
            <button className="bare small" onClick={() => setVersionsOf(null)}>Sluiten</button>
          </header>
          <Versions fragment={opened} disabled={disabled} onOpen={onOpen} onRemove={onRemove} />
        </div>
      )}
    </>
  )
}

/* --- B: one row per fragment, numbered like the fragments above ----------------------- */

function Rows({ made, candidates, source, fresh, disabled, onOpen, onRemove }: Shown) {
  const [versionsOf, setVersionsOf] = useState<string | null>(null)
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
            <span className="no">{index >= 0 ? String(index + 1).padStart(2, '0') : '·'}</span>
            <button className="row-frame" tabIndex={-1} aria-hidden="true" onClick={() => onOpen(latest.projectId)}>
              <Frame source={source} at={frameAt(latest)} />
            </button>
            <div className="row-main">
              <strong className="made-title">{fragment.title}</strong>
              <span className="meta">
                {isNew && <span className="new">Net gemaakt</span>}
                <span className="tc">{span(latest)}</span> · {length(latest)}
              </span>
            </div>
            <div className="row-acts">
              {count > 1 && (
                <button className="bare small" aria-expanded={open}
                        onClick={() => setVersionsOf(open ? null : fragment.key)}>
                  {count} versies {open ? '▴' : '▾'}
                </button>
              )}
              <button className="primary small" onClick={() => onOpen(latest.projectId)}>Bewerken →</button>
            </div>
            {open && <Versions fragment={fragment} disabled={disabled} onOpen={onOpen} onRemove={onRemove} />}
          </li>
        )
      })}
    </ul>
  )
}

/* --- C: the clip last worked on up front, the rest beside it ---------------------------- */

function Featured({ made, source, fresh, disabled, onOpen, onRemove }: Shown) {
  const [older, setOlder] = useState(false)
  // What was just made comes first; otherwise whatever was worked on last.
  const newest = (list: Made[]) => list.reduce((a, b) => (b.versions[0].createdAt > a.versions[0].createdAt ? b : a))
  const justMade = made.filter((f) => fresh.has(f.versions[0].projectId))
  const lead = newest(justMade.length ? justMade : made)
  const rest = made.filter((f) => f !== lead)
  const latest = lead.versions[0]
  const isNew = fresh.has(latest.projectId)
  return (
    <div className={`made-featured${rest.length ? '' : ' alone'}`}>
      <div className="lead">
        <button className="lead-frame" tabIndex={-1} aria-hidden="true" onClick={() => onOpen(latest.projectId)}>
          <Frame source={source} at={frameAt(latest)} />
          <span className="reel-len">{length(latest)}</span>
        </button>
        <div className="lead-body">
          <span className="kicker">{isNew ? 'Net gemaakt' : 'Laatst gemaakt'}</span>
          <h3>{lead.title}</h3>
          <span className="meta"><span className="tc">{span(latest)}</span> in de dienst</span>
          <div className="lead-acts">
            <button className="primary" onClick={() => onOpen(latest.projectId)}>Bewerken →</button>
            {lead.versions.length > 1 && (
              <button className="bare small" aria-expanded={older} onClick={() => setOlder(!older)}>
                {lead.versions.length} versies {older ? '▴' : '▾'}
              </button>
            )}
          </div>
          {older && <Versions fragment={lead} disabled={disabled} onOpen={onOpen} onRemove={onRemove} />}
        </div>
      </div>
      {rest.length > 0 && (
        <div className="others">
          <h3 className="others-title">Ook van deze dienst</h3>
          <ul aria-label="Andere clips van deze dienst">
            {rest.map((fragment) => {
              const v = fragment.versions[0]
              return (
                <li key={fragment.key}>
                  <button className={`other${fresh.has(v.projectId) ? ' fresh' : ''}`} onClick={() => onOpen(v.projectId)}>
                    <Frame source={source} at={frameAt(v)} />
                    <span className="other-text">
                      <strong>{fragment.title}</strong>
                      <span className="meta">
                        <span className="tc">{span(v)}</span> · {length(v)}
                        {fragment.versions.length > 1 && ` · ${fragment.versions.length} versies`}
                      </span>
                    </span>
                    <span className="go" aria-hidden="true">→</span>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
