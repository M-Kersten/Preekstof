import { useId, useState, type ReactNode } from 'react'

interface Props {
  children: ReactNode
  /** The word on the button while it is shut. */
  label?: string
}

/**
 * The rest of an explanation, one click away.
 *
 * Every option used to carry its whole reasoning in grey beside it. Read once it helps; on
 * every Sunday after that it is a wall the eye has to cross to find the button. So an option
 * says what it does in a few words, and this holds the why.
 *
 * It renders as two siblings, the button and the text, so the parent decides where each
 * goes: the button beside the label, the text on a line of its own underneath.
 */
export default function Explain({ children, label = 'Uitleg' }: Props) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <>
      <button type="button" className="explain-toggle" aria-expanded={open} aria-controls={id}
              onClick={() => setOpen(!open)}>
        {open ? 'Minder' : label}
      </button>
      {open && <div id={id} className="explain">{children}</div>}
    </>
  )
}
