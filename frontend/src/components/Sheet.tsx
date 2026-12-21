import { useEffect, type ReactNode } from 'react'

interface Props {
  title: string
  intro?: ReactNode
  onClose: () => void
  children: ReactNode
}

/**
 * A window over the page for something you do now and then. Escape, the cross and a click
 * beside it all close it, as every window in the app does.
 */
export default function Sheet({ title, intro, onClose, children }: Props) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) onClose()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])

  return (
    <div className="sheet" role="dialog" aria-label={title}
         onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet-box">
        <header>
          <div>
            <h2>{title}</h2>
            {intro && <p className="intro">{intro}</p>}
          </div>
          <button className="bare" onClick={onClose} aria-label="Sluiten">✕</button>
        </header>
        {children}
      </div>
    </div>
  )
}
