import { useRef, useState } from 'react'
import { api, serviceApi } from '../api'

interface Props {
  serviceId: string
  preacher: string
  onSaved: (preacher: string) => void
  onError: (e: unknown) => void
}

/** The names this church has had before: from the word list, and from earlier services. */
async function knownNames(): Promise<string[]> {
  const [summaries, brands] = await Promise.all([
    serviceApi.recent().catch(() => []),
    api.brands().catch(() => []),
  ])
  const active = brands.find((b) => b.active)
  const brand = active ? await api.brand(active.id).catch(() => null) : null
  const names = [...(brand?.vocabulary.preachers ?? []), ...summaries.map((s) => s.preacher)]
  return [...new Set(names.map((n) => n.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'nl'))
}

/**
 * Who preached, said and changed where you look at the service. Kerkdienstgemist has a
 * field for it that plenty of churches leave empty, and then every Sunday in the list is
 * called "Kerkdienst ochtend". The name also helps the writing out and the search.
 */
export default function Preacher({ serviceId, preacher, onSaved, onError }: Props) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(preacher)
  const [names, setNames] = useState<string[]>([])
  // Enter closes the field, and a field that goes away can still say it lost focus.
  const closed = useRef(false)

  const open = () => {
    closed.current = false
    setDraft(preacher)
    setEditing(true)
    knownNames().then(setNames).catch(() => setNames([]))
  }
  const save = () => {
    if (closed.current) return
    closed.current = true
    setEditing(false)
    const name = draft.trim()
    if (name === preacher) return
    serviceApi.setPreacher(serviceId, name).then((s) => onSaved(s.preacher)).catch(onError)
  }

  if (!editing) {
    return preacher ? (
      <button className="link preacher-name" onClick={open} title="Voorganger wijzigen">
        {preacher} <span aria-hidden="true">✎</span>
      </button>
    ) : (
      <button className="link preacher-name empty" onClick={open}>+ Voorganger</button>
    )
  }
  return (
    <span className="preacher-edit">
      <input
        autoFocus
        aria-label="Voorganger"
        list={`preachers-${serviceId}`}
        value={draft}
        placeholder="ds. J. de Vries"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save()
          if (e.key === 'Escape') {
            e.preventDefault()
            closed.current = true
            setEditing(false)
          }
        }}
      />
      <datalist id={`preachers-${serviceId}`}>
        {names.map((n) => <option key={n} value={n} />)}
      </datalist>
    </span>
  )
}
