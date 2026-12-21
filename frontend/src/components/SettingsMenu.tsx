import { useEffect, useRef, useState } from 'react'
import type { SetupState } from '../api'

interface Item {
  label: string
  /** What it is for, under the label: these are rare enough that nobody remembers which is which. */
  says: string
  icon: React.ReactNode
  onPick: () => void
  /** Something here is not in order yet, and the app does less until it is. */
  wants?: boolean
}

/** Sliders: what you set once for the church and then leave alone. */
const BrandIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M2 4.6h12M2 11.4h12" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    <circle cx="5.8" cy="4.6" r="1.9" fill="currentColor" />
    <circle cx="10.4" cy="11.4" r="1.9" fill="currentColor" />
  </svg>
)

/** A bin: making room on the disk. */
const TidyIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M2.6 4.3h10.8M6.2 4.3V3c0-.4.3-.8.7-.8h2.2c.4 0 .7.4.7.8v1.3"
          stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    <path d="M4 4.3h8l-.6 8.4c0 .6-.5 1.1-1.1 1.1H5.7c-.6 0-1.1-.5-1.1-1.1z"
          stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
  </svg>
)

/** A glass over the text: who reads the sermon for the moments in it. */
const ReaderIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <circle cx="7" cy="7" r="4.4" stroke="currentColor" strokeWidth="1.4" />
    <path d="m10.3 10.3 3.2 3.2M5.2 6h3.6M5.2 8h2.4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
  </svg>
)

/** Round again: the first steps once more. */
const AgainIcon = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M13 8a5 5 0 1 1-1.5-3.6M13 2.6v2.2h-2.2" stroke="currentColor" strokeWidth="1.4"
          strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

const Chevron = () => (
  <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
    <path d="m2.5 3.8 2.5 2.5 2.5-2.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)

interface Props {
  onBrand: () => void
  onReader: () => void
  /** Who looks for the moments now, and whether that can work. */
  reader: SetupState
  onTidy: () => void
  onAgain: () => void
}

function readerSays(reader: SetupState): string {
  if (reader.preparing) return 'Het model voor deze computer wordt klaargezet'
  if (reader.provider === 'ollama') return 'Een model op deze computer doet het'
  return reader.hasKey ? 'Claude doet het, met jullie sleutel' : 'Nog geen sleutel: nu zoekt niemand de momenten'
}

/**
 * The things in the bar that are not the work itself, under one button.
 *
 * Each of them is done once a month or once ever, and side by side they weighed as much as
 * the two workspaces you use every Sunday. They also pushed the bar onto a second row on a
 * laptop screen.
 */
export default function SettingsMenu({ onBrand, onReader, reader, onTidy, onAgain }: Props) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      button.current?.focus()
    }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', key)
    // The first item takes the focus, so the keyboard can carry on from where it opened.
    box.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus()
    return () => {
      document.removeEventListener('mousedown', away)
      document.removeEventListener('keydown', key)
    }
  }, [open])

  // Each label is the title of the window it opens, so nobody wonders whether they are in
  // the right place. "Merk" was a word from marketing; a church says huisstijl.
  const items: Item[] = [
    { label: 'Kerk en huisstijl', says: 'Gegevens, ondertitels, eindscherm, woorden en delen', icon: <BrandIcon />, onPick: onBrand },
    {
      label: 'Momenten zoeken',
      says: readerSays(reader),
      icon: <ReaderIcon />,
      onPick: onReader,
      wants: !reader.hasKey && !reader.preparing,
    },
    { label: 'Ruimte vrijmaken', says: 'Oude opnames van de schijf halen', icon: <TidyIcon />, onPick: onTidy },
    { label: 'Eerste stappen opnieuw', says: 'Het welkom nog eens, met wat je al invulde erin', icon: <AgainIcon />, onPick: onAgain },
  ]
  const wanting = items.some((item) => item.wants)

  /** Up and down walk the items, as in any menu. */
  const walk = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    e.preventDefault()
    const all = [...(box.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])]
    const at = all.indexOf(document.activeElement as HTMLButtonElement)
    const next = (at + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length
    all[next]?.focus()
  }

  return (
    <div className="settings" ref={box}>
      <button
        ref={button}
        className="settings-open"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <BrandIcon /> <span>Instellingen</span> <Chevron />
        {wanting && <span className="wants" aria-label="Er ontbreekt iets" />}
      </button>
      {open && (
        <div className="settings-menu" role="menu" aria-label="Instellingen" onKeyDown={walk}>
          {items.map((item) => (
            <button
              key={item.label}
              role="menuitem"
              onClick={() => {
                setOpen(false)
                item.onPick()
              }}
            >
              {item.icon}
              <span>
                <strong>{item.label}{item.wants && <span className="wants" aria-hidden="true" />}</strong>
                <span className={item.wants ? 'meta wrong' : 'meta'}>{item.says}</span>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
