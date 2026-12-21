export type Reader = 'anthropic' | 'ollama'

interface Props {
  picked: Reader
  onPick: (reader: Reader) => void
  /** Who does it now, once that has been settled. */
  now?: Reader
}

const READERS: { key: Reader; name: string; says: string }[] = [
  {
    key: 'anthropic', name: 'Claude',
    says: 'Een minuut per dienst, voor ongeveer drie cent. De tekst van de preek gaat naar Anthropic.',
  },
  {
    key: 'ollama', name: 'Deze computer',
    says: 'Gratis, en er gaat niets naar buiten. Het duurt langer en de momenten zijn minder goed gekozen.',
  },
]

/** Claude or a model on this computer, with what each of them costs you. */
export default function ReaderChoice({ picked, onPick, now }: Props) {
  return (
    <fieldset className="readers">
      <legend>Wie zoekt de momenten?</legend>
      {READERS.map((r) => (
        <label key={r.key} className={picked === r.key ? 'on' : ''}>
          <input type="radio" name="reader" checked={picked === r.key} onChange={() => onPick(r.key)} />
          <span>
            <strong>{r.name}{now === r.key && <span className="in-use">In gebruik</span>}</strong>
            <span className="meta">{r.says}</span>
          </span>
        </label>
      ))}
    </fieldset>
  )
}
