import { Fragment, useEffect, useState } from 'react'
import { serviceApi, type Vocabulary } from '../../api'
import ListInput from '../ListInput'

export type WordGroup = 'preachers' | 'series' | 'songbooks' | 'places' | 'extra'

// A bare name as placeholder read as a name already filled in, so each one says it is an
// example. The line under the label says what belongs there.
const GROUPS: { key: WordGroup; id: string; label: string; says: string; placeholder: string }[] = [
  { key: 'preachers', id: 'vpreach', label: 'Voorgangers', says: 'ook gastpredikanten', placeholder: 'Bijvoorbeeld ds. Dirk de Bree' },
  { key: 'series', id: 'vseries', label: 'Series', says: 'namen van preekseries', placeholder: 'Bijvoorbeeld Onderweg' },
  { key: 'songbooks', id: 'vsongs', label: 'Liedbundels', says: 'die genoemd worden', placeholder: 'Bijvoorbeeld Opwekking' },
  { key: 'places', id: 'vplaces', label: 'Locaties', says: 'wijken en gebouwen', placeholder: 'Bijvoorbeeld Wittevrouwen' },
  { key: 'extra', id: 'vextra', label: 'Overig', says: 'wat vaak verkeerd gaat', placeholder: 'Bijvoorbeeld Emmaüs' },
]

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

interface Props {
  vocabulary: Vocabulary
  onChange: (group: WordGroup, words: string[]) => void
  onForget: (heard: string) => void
}

/**
 * Names a speech model cannot guess. Everything here is handed to the transcription before
 * it starts listening, so the better this list is, the less there is to correct afterwards.
 */
export default function WordsTab({ vocabulary, onChange, onForget }: Props) {
  const corrections = Object.entries(vocabulary.corrections)

  // Who preached in the services already here. Kerkdienstgemist says so, or somebody typed
  // it in; either way the name is known and only has to be clicked into the list.
  const [heard, setHeard] = useState<string[]>([])
  useEffect(() => {
    let alive = true
    serviceApi.recent()
      .then((list) => {
        if (!alive) return
        const names: string[] = []
        for (const s of list) {
          const name = s.preacher?.trim()
          if (name && !names.some((n) => same(n, name))) names.push(name)
        }
        setHeard(names)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [])
  const known = heard.filter((name) => !vocabulary.preachers.some((p) => same(p, name)))
  return (
    <>
      <p className="tab-intro">
        Namen die de computer niet kan raden. Ze gaan mee naar het uitschrijven, dus hoe meer
        hiervan klopt, hoe minder je in de ondertitels hoeft te verbeteren. Typ een naam en druk
        op Enter.
      </p>
      <div className="fields wide-labels">
        {GROUPS.map((g) => (
          <Fragment key={g.key}>
            <label htmlFor={g.id} className="word-label">
              <span>{g.label}</span>
              <span className="meta">{g.says}</span>
            </label>
            <ListInput
              id={g.id}
              values={vocabulary[g.key]}
              onChange={(words) => onChange(g.key, words)}
              placeholder={g.placeholder}
            />
            {g.key === 'preachers' && known.length > 0 && (
              <>
                <span />
                <div className="word-hints">
                  <span className="meta">Uit je diensten:</span>
                  {known.map((name) => (
                    <button key={name} className="small" title={`${name} aan de voorgangers toevoegen`}
                            onClick={() => onChange('preachers', [...vocabulary.preachers, name])}>
                      + {name}
                    </button>
                  ))}
                </div>
              </>
            )}
          </Fragment>
        ))}
      </div>

      <div className="group">
        <h3>Zelf geleerd</h3>
        {corrections.length === 0 ? (
          <p className="hint">
            Nog niets. Verbeter je een naam in de ondertitels, dan wordt die verbetering hier
            onthouden en de volgende keer meteen toegepast.
          </p>
        ) : (
          <>
            <p className="hint">
              {corrections.length} verbetering{corrections.length === 1 ? '' : 'en'} uit eerdere
              diensten. Deze worden na het uitschrijven automatisch toegepast.
            </p>
            <div className="fixes">
              {corrections.map(([heard, meant]) => (
                <span key={heard} className="fix">
                  <span className="was">{heard}</span> → <strong>{meant}</strong>
                  <button className="bare" title={`"${heard}" niet meer verbeteren`} onClick={() => onForget(heard)}>✕</button>
                </span>
              ))}
            </div>
          </>
        )}
      </div>
    </>
  )
}
