import { useEffect, useState } from 'react'
import { ApiError, serviceApi, type ChurchInfo } from '../../api'
import { stationNumber } from '../../church'
import Explain from '../Explain'
import ListInput from '../ListInput'

interface Props {
  church: ChurchInfo
  onChange: (patch: Partial<ChurchInfo>) => void
}

/**
 * "1000", "10.00" and "10u00" are all ten o'clock; written the one way, they line up on the
 * end screen. A place after the time stays as it was typed.
 */
const tidyTime = (text: string) => {
  const t = text.trim().replace(/\s+/g, ' ')
  const m = /^(\d{1,2})(?:[.:hu](\d{2})|(\d{2}))(\s.*)?$/.exec(t)
  if (!m || (!m[2] && m[1].length < 2 && !m[3])) return t
  return `${m[1].padStart(2, '0')}:${m[2] ?? m[3]}${m[4] ?? ''}`
}

/**
 * Who the church is. The name, the times and the Instagram account end up on the end screen
 * behind every video; the Kerkdienstgemist page is where the services are fetched from.
 */
export default function ChurchTab({ church, onChange }: Props) {
  const station = church.kerkdienstgemistStation.trim()
  // The number is looked up as it is typed, so a wrong one says so here, with the name of
  // the church it does belong to, and not on Sunday when the list of services stays empty.
  const [found, setFound] = useState<{ station: string; name?: string; wrong?: string } | null>(null)
  useEffect(() => {
    if (!/^\d+$/.test(station)) return
    let alive = true
    const handle = setTimeout(() => {
      serviceApi.station(station)
        .then((answer) => alive && setFound({ station, name: answer.name }))
        .catch((e) => alive && setFound({ station, wrong: e instanceof ApiError || e instanceof Error ? e.message : String(e) }))
    }, 500)
    return () => {
      alive = false
      clearTimeout(handle)
    }
  }, [station])
  const check = found?.station === station ? found : null
  const link = station
    ? `https://kerkdienstgemist.nl/stations/${encodeURIComponent(station)}`
    : 'https://kerkdienstgemist.nl/'

  return (
    <>
      <p className="tab-intro">
        Naam, tijden en Instagram komen op het eindscherm achter elke video. Hoe dat eruitziet
        regel je bij Eindscherm.
      </p>
      <div className="fields wide-labels">
        <label htmlFor="bname">Naam van de kerk</label>
        <input id="bname" value={church.churchName} onChange={(e) => onChange({ churchName: e.target.value })} />

        <label htmlFor="btimes">Diensttijden</label>
        <ListInput
          id="btimes"
          values={church.serviceTimes}
          tidy={tidyTime}
          onChange={(serviceTimes) => onChange({ serviceTimes })}
          placeholder="10:00"
        />
        <p className="hint span">Typ een tijd en druk op Enter. Met een plaats erbij mag ook: 10:00 Wittevrouwen.</p>

        <label htmlFor="binsta">Instagram</label>
        <input
          id="binsta"
          value={church.instagram}
          placeholder="@jouwkerk"
          onChange={(e) => onChange({ instagram: e.target.value })}
          // Whoever types the account name without the @ means the account all the same.
          onBlur={(e) => {
            const name = e.target.value.trim().replace(/^https?:\/\/(www\.)?instagram\.com\//, '').replace(/\/$/, '')
            onChange({ instagram: name && !name.startsWith('@') ? `@${name}` : name })
          }}
        />
      </div>

      <div className="group">
        <h3>Diensten ophalen van Kerkdienstgemist</h3>
        <p className="hint">
          Dan staan jullie diensten klaar op de dienstpagina, en hoef je niets te uploaden.
        </p>
        <div className="fields wide-labels">
          <label htmlFor="bstation">Pagina van je kerk</label>
          <div className="station-field">
            <input
              id="bstation"
              value={church.kerkdienstgemistStation}
              onChange={(e) => onChange({ kerkdienstgemistStation: stationNumber(e.target.value) })}
              placeholder="Plak het adres, of alleen het nummer"
            />
            {station && !/^\d+$/.test(station) ? (
              <span className="wrong">Dat is geen nummer. Plak het adres van de pagina van je kerk.</span>
            ) : check?.name ? (
              <span className="ok">✓ {check.name}</span>
            ) : check?.wrong ? (
              <span className="wrong">{check.wrong}</span>
            ) : station ? (
              <span className="meta">Even kijken…</span>
            ) : null}
          </div>
          <span />
          <div className="inline">
            <a href={link} target="_blank" rel="noreferrer">
              {station ? 'Pagina van deze kerk openen ↗' : 'Zoek je kerk op Kerkdienstgemist ↗'}
            </a>
            <Explain label="Waar vind ik dat?">
              Open de pagina van je kerk op Kerkdienstgemist en kopieer het adres uit de adresbalk,
              bijvoorbeeld <span className="tc">kerkdienstgemist.nl/stations/<strong>1341</strong>/events</span>.
              Plak het hierboven; de app haalt het nummer eruit.
            </Explain>
          </div>
        </div>
      </div>
    </>
  )
}
