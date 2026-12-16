import type { ReactNode } from 'react'
import Explain from './Explain'

interface Props {
  checked: boolean
  onChange: (on: boolean) => void
  disabled?: boolean
  title: string
  /** What it does, in a few words, always in view. */
  says?: ReactNode
  /** Why, and what it costs: behind Uitleg. */
  children?: ReactNode
  className?: string
}

/** A box to tick, one line about it, and the rest of the story when somebody asks for it. */
export default function Option({ checked, onChange, disabled, title, says, children, className }: Props) {
  return (
    <div className={`option ${className ?? ''}`}>
      <label>
        <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
        <strong>{title}</strong>
      </label>
      {says && <span className="says">{says}</span>}
      {children && <Explain>{children}</Explain>}
    </div>
  )
}
