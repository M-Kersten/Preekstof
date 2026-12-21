import { useEffect, useState } from 'react'
import { ApiError, serviceApi, type StationServices as Listing } from '../api'
import { openBrand } from '../church'
import { minutes, said } from '../serviceTimes'
import Explain from './Explain'
import Still from './Still'

interface Props {
  /** The number from the brand, empty when the church has not filled one in. */
  station: string
  /** True while something else on the page is already busy. */
  disabled: boolean
  onPick: (url: string) => void
  /** Services already fetched from here, by their address: the service they became, and
      who preached as it was filled in there. */
  fetched?: Record<string, { id: string; preacher: string }>
  onOpen?: (serviceId: string) => void
}

/**
 * The services this church has standing on kerkdienstgemist, so the usual Sunday is one
 * click instead of a trip to another site and a copied address. Without a station number
 * this is where you learn what to fill in and where to find it.
 */
export default function StationServices({ station, disabled, onPick, fetched = {}, onOpen }: Props) {
  const [listing, setListing] = useState<Listing | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(Boolean(station))
  const [older, setOlder] = useState(false) // fetching the next page of ten

  /** The next ten, older ones, under the ones already there. */
  const more = async () => {
    if (!listing || older) return
    setOlder(true)
    try {
      const next = await serviceApi.station(station, (listing.page ?? 1) + 1)
      const seen = new Set(listing.services.map((s) => s.id))
      setListing({ ...next, services: [...listing.services, ...next.services.filter((s) => !seen.has(s.id))] })
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : String(e))
    } finally {
      setOlder(false)
    }
  }

  // A different number is a different church, so the parent remounts this with a key and
  // the state starts empty; nothing here has to undo what the last one left behind.
  useEffect(() => {
    if (!station) return
    let alive = true
    serviceApi
      .station(station)
      .then((found) => alive && setListing(found))
      .catch((e) => {
        if (!alive) return
        setListing(null)
        setError(e instanceof ApiError || e instanceof Error ? e.message : String(e))
      })
      .finally(() => alive && setBusy(false))
    return () => {
      alive = false
    }
  }, [station])

  if (!station) {
    return (
      <div className="station empty-station">
        <div>
          <strong>Je diensten hier laten staan?</strong>
          <div className="hint">
            <span className="says">Vul het nummer van je kerk op Kerkdienstgemist in, dan staan jullie diensten hier klaar.</span>
            <Explain label="Waar vind ik dat?">
              Het nummer staat in het adres van de pagina van je kerk:{' '}
              <span className="tc">kerkdienstgemist.nl/stations/<strong>1341</strong></span>. Daarna
              hoef je er niet meer heen.
            </Explain>
          </div>
        </div>
        <div className="row">
          <button className="small" onClick={() => openBrand('church')}>Nummer instellen</button>
          <a href="https://kerkdienstgemist.nl/" target="_blank" rel="noreferrer">Zoek je kerk ↗</a>
        </div>
      </div>
    )
  }

  if (busy && !listing) return <p className="empty">Diensten van je kerk worden opgehaald…</p>

  if (error) {
    return (
      <div className="station">
        <div className="error">{error}</div>
        <div className="row">
          <button className="small" onClick={() => openBrand('church')}>Nummer aanpassen</button>
          <a href="https://kerkdienstgemist.nl/" target="_blank" rel="noreferrer">Zoek je kerk ↗</a>
        </div>
      </div>
    )
  }

  if (!listing) return null

  return (
    <div className="station">
      <header>
        <strong>{listing.name}</strong>
        <a href={listing.url} target="_blank" rel="noreferrer">Op kerkdienstgemist ↗</a>
      </header>
      {listing.services.length === 0 ? (
        <p className="hint">Er staan op dit moment geen diensten klaar bij deze kerk.</p>
      ) : (
        <ul>
          {listing.services.map((s) => (
            <li key={s.id} className="whole-row">
              <Still src={s.poster} length={minutes(s.duration)} />
              <div className="what">
                <strong>{said(s.when)}</strong>
                <span className="meta">{s.title}</span>
                {/* The church's own page first; a name filled in here after fetching
                    stands in for one the page left empty. */}
                {(s.preacher || fetched[s.url]?.preacher) && (
                  <span className="preacher">{s.preacher || fetched[s.url]?.preacher}</span>
                )}
              </div>
              {/* Fetching it again would fetch two gigabytes and start the writing out from
                  scratch, next to the one that already has its moments. */}
              {fetched[s.url] && onOpen ? (
                <span className="already">
                  <span className="meta">Al binnen</span>
                  <button className="small stretch" disabled={disabled} onClick={() => onOpen(fetched[s.url].id)}>Openen</button>
                </span>
              ) : (
                <button className="small stretch" disabled={disabled} onClick={() => onPick(s.url)}>Ophalen</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {listing.more ? (
        <div className="row older">
          <button className="small" disabled={older} onClick={more}>
            {older ? 'Oudere diensten worden opgehaald…' : 'Oudere diensten laden'}
          </button>
          {listing.total ? (
            <span className="meta">{listing.services.length} van de {listing.total} die op Kerkdienstgemist staan</span>
          ) : null}
        </div>
      ) : (
        <p className="hint">
          {(listing.page ?? 1) > 1 ? 'Dit zijn alle diensten die op Kerkdienstgemist staan. ' : ''}
          Een oudere dienst? Plak het adres ervan hieronder.
        </p>
      )}
    </div>
  )
}
