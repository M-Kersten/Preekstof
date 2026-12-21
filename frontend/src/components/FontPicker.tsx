import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { FontFamily } from '../api'
import { resolveWeight } from '../fonts'
import { cssWeight } from '../subtitleLayout'

/**
 * What each family that ships is like, in the words somebody choosing would use. A family
 * dropped into templates/fonts that is not named here stands under Overig, so adding one
 * still needs no code.
 */
const KINDS: { kind: string; fonts: Record<string, string> }[] = [
  { kind: 'Strak', fonts: { Inter: 'neutraal, leest overal', Arial: 'van de computer zelf' } },
  { kind: 'Vriendelijk', fonts: { Montserrat: 'rond en open', Poppins: 'geometrisch', Nunito: 'zachte, ronde uiteinden' } },
  { kind: 'Smal en krachtig', fonts: { Oswald: 'past meer woorden per regel', 'Bebas Neue': 'hoofdletters, één dikte', Anton: 'zwaar, één dikte' } },
  { kind: 'Met schreef', fonts: { Lora: 'rustig en klassiek', 'Playfair Display': 'sierlijk, voor koppen', Bitter: 'stevig, goed leesbaar' } },
  { kind: 'Met karakter', fonts: { Caveat: 'handgeschreven', 'Courier Prime': 'typemachine, voor een citaat' } },
]

/** The families in the order they are shown, each with its heading and its few words. */
function arrange(families: FontFamily[]): { name: string; kind: string; says: string }[] {
  const known = KINDS.flatMap(({ kind, fonts }) =>
    Object.entries(fonts)
      .filter(([name]) => families.some((f) => f.name === name))
      .map(([name, says]) => ({ name, kind, says })))
  const rest = families
    .filter((f) => !known.some((k) => k.name === f.name))
    .map((f) => ({ name: f.name, kind: 'Overig', says: '' }))
  return [...known, ...rest]
}

interface Props {
  families: FontFamily[]
  /** The family chosen, or '' for "the same as …" when `inherit` is given. */
  value: string
  onChange: (font: string) => void
  /** Offer an empty choice that takes another family, named so it can be drawn in it. */
  inherit?: { label: string; font: string }
  id?: string
  /** For a picker without a visible <label>. */
  label?: string
}

/**
 * A font list that shows every font in itself.
 *
 * A plain <select> cannot: on a Mac, and in the window the desktop app opens, the list is
 * drawn by the operating system in its own font, so finding out what Caveat looks like meant
 * choosing it and looking at the preview, once per font. This one draws each name in its face,
 * under a heading that says what kind of letter it is.
 */
export default function FontPicker({ families, value, onChange, inherit, id, label }: Props) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [place, setPlace] = useState<{ left: number; top: number; width: number; up: boolean; room: number } | null>(null)
  const button = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const listId = useId()

  const rows = [
    ...(inherit ? [{ name: '', kind: '', says: '' }] : []),
    ...arrange(families),
  ]
  const at = Math.max(0, rows.findIndex((r) => r.name === value))
  const face = (name: string) => {
    const font = name || inherit?.font || ''
    return { fontFamily: `'${font}', sans-serif`, fontWeight: cssWeight(resolveWeight(families, font, 'semibold')) }
  }
  const shown = value === '' && inherit ? `${inherit.label} (${inherit.font})` : value

  // Placed against the window rather than inside the panel: the brand window scrolls its
  // middle, and a list that hangs out of the bottom of that would be cut off.
  const measure = () => {
    const r = button.current?.getBoundingClientRect()
    if (!r) return
    const below = window.innerHeight - r.bottom - 12
    const above = r.top - 12
    const up = below < 260 && above > below
    setPlace({ left: r.left, top: up ? r.top - 4 : r.bottom + 4, width: Math.max(r.width, 260), up, room: up ? above : below })
  }

  useLayoutEffect(() => {
    if (!open) return
    measure()
  }, [open])

  useEffect(() => {
    if (!open) return
    setActive(at)
    list.current?.focus()
    const away = (e: MouseEvent) => {
      const t = e.target as Node
      if (!button.current?.contains(t) && !list.current?.contains(t)) setOpen(false)
    }
    // Scrolling the panel underneath moves the button; the list goes along.
    const follow = (e: Event) => {
      if (list.current?.contains(e.target as Node)) return
      measure()
    }
    document.addEventListener('mousedown', away)
    window.addEventListener('scroll', follow, true)
    window.addEventListener('resize', measure)
    return () => {
      document.removeEventListener('mousedown', away)
      window.removeEventListener('scroll', follow, true)
      window.removeEventListener('resize', measure)
    }
    // `at` is read once, when the list opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useEffect(() => {
    if (!open) return
    list.current?.querySelector(`[data-row="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active, open])

  const choose = (index: number) => {
    const row = rows[index]
    if (!row) return
    onChange(row.name)
    setOpen(false)
    button.current?.focus()
  }

  const keys = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const step = e.key === 'ArrowDown' ? 1 : -1
      setActive((a) => Math.min(rows.length - 1, Math.max(0, a + step)))
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault()
      setActive(e.key === 'Home' ? 0 : rows.length - 1)
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      choose(active)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation() // the brand window closes on Escape too; one at a time
      setOpen(false)
      button.current?.focus()
    } else if (e.key === 'Tab') {
      setOpen(false)
    } else if (e.key.length === 1 && /\S/.test(e.key)) {
      // A letter jumps to the first font that starts with it, as in any list.
      const letter = e.key.toLowerCase()
      const from = rows.findIndex((r, i) => i > active && r.name.toLowerCase().startsWith(letter))
      const next = from >= 0 ? from : rows.findIndex((r) => r.name.toLowerCase().startsWith(letter))
      if (next >= 0) setActive(next)
    }
  }

  return (
    <>
      <button
        ref={button}
        id={id}
        type="button"
        className="font-pick"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={label}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault()
            setOpen(true)
          }
        }}
      >
        <span className="name" style={face(value)}>{shown}</span>
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
          <path d="m2.5 3.8 2.5 2.5 2.5-2.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && place && createPortal(
        <ul
          ref={list}
          id={listId}
          role="listbox"
          tabIndex={-1}
          aria-label={label ?? 'Lettertype'}
          aria-activedescendant={`${listId}-${active}`}
          className="font-list"
          style={{
            left: Math.min(place.left, window.innerWidth - place.width - 8),
            width: place.width,
            maxHeight: Math.min(380, place.room),
            ...(place.up ? { bottom: window.innerHeight - place.top } : { top: place.top }),
          }}
          onKeyDown={keys}
        >
          {rows.map((row, i) => {
            const heading = row.kind && row.kind !== rows[i - 1]?.kind
            return (
              <li key={row.name || '-'} role="presentation">
                {heading && <div className="kind" aria-hidden="true">{row.kind}</div>}
                <div
                  id={`${listId}-${i}`}
                  data-row={i}
                  role="option"
                  aria-selected={row.name === value}
                  className={`${i === active ? 'active' : ''} ${row.name === value ? 'chosen' : ''}`}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => choose(i)}
                >
                  <span className="name" style={face(row.name)}>
                    {row.name || `${inherit?.label} (${inherit?.font})`}
                  </span>
                  {row.says && <span className="says">{row.says}</span>}
                </div>
              </li>
            )
          })}
        </ul>,
        document.body,
      )}
    </>
  )
}
