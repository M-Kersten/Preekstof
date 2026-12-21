import { Fragment } from 'react'
import type { Vocabulary } from '../../api'
import ListInput from '../ListInput'

export type WordGroup = 'preachers' | 'series' | 'songbooks' | 'places' | 'extra'

const GROUPS: { key: WordGroup; id: string; label: string; placeholder: string }[] = [
  { key: 'preachers', id: 'vpreach', label: 'Voorgangers', placeholder: 'Dirk de Bree' },
  { key: 'series', id: 'vseries', label: 'Series', placeholder: 'Onderweg' },
  { key: 'songbooks', id: 'vsongs', label: 'Liedbundels', placeholder: 'Opwekking' },
  { key: 'places', id: 'vplaces', label: 'Locaties', placeholder: 'Wittevrouwen' },
  { key: 'extra', id: 'vextra', label: 'Overig', placeholder: 'een woord dat vaak misgaat' },
]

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
            <label htmlFor={g.id}>{g.label}</label>
            <ListInput
              id={g.id}
              values={vocabulary[g.key]}
              onChange={(words) => onChange(g.key, words)}
              placeholder={g.placeholder}
            />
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
