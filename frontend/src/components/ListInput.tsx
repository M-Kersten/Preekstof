import { useState } from 'react'

interface Props {
  id?: string
  values: string[]
  onChange: (values: string[]) => void
  placeholder?: string
  /** Tidies one item before it is added, for instance a time typed as 1000. Empty drops it. */
  tidy?: (item: string) => string
  /** What ends an item besides Enter. A comma, unless a space does too, as between hashtags. */
  breaks?: RegExp
}

/**
 * A list typed one item at a time: each becomes a chip with its own cross.
 *
 * These were plain fields with commas in between, read back on every key. A comma, and a
 * space, vanished the moment it was typed, so "Dirk de Bree" came out as "DirkdeBree" and a
 * second service time could only be pasted in. Here the item being typed is kept apart until
 * Enter, a comma or leaving the field turns it into a chip.
 */
export default function ListInput({ id, values, onChange, placeholder, tidy = (s) => s.trim(), breaks = /,/ }: Props) {
  const [draft, setDraft] = useState('')

  const add = (text: string) => {
    const fresh = [...new Set(text.split(breaks).map(tidy))].filter((item) => item && !values.includes(item))
    if (fresh.length) onChange([...values, ...fresh])
    setDraft('')
  }

  return (
    <div className="list-input" onClick={(e) => (e.currentTarget.querySelector('input') as HTMLInputElement)?.focus()}>
      {values.map((item) => (
        <span key={item} className="chip-item">
          {item}
          <button type="button" className="bare" aria-label={`${item} weghalen`}
                  onClick={() => onChange(values.filter((v) => v !== item))}>✕</button>
        </span>
      ))}
      <input
        id={id}
        value={draft}
        placeholder={values.length ? 'Nog een toevoegen…' : placeholder}
        onChange={(e) => {
          const text = e.target.value
          if (breaks.test(text)) add(text)
          else setDraft(text)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            add(draft)
          } else if (e.key === 'Backspace' && !draft && values.length) {
            onChange(values.slice(0, -1))
          }
        }}
        onBlur={() => draft.trim() && add(draft)}
      />
    </div>
  )
}
