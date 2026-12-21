import { useEffect, useRef, useState } from 'react'
import { api, type Brand, type BrandSummary, type ChurchInfo, type LogoFile, type OutroConfig, type ShareSettings, type Style } from '../api'
import { announceBrandChange } from '../church'
import { useFonts } from '../fonts'
import Mishap from './Mishap'
import ChurchTab from './brand/ChurchTab'
import OutroTab from './brand/OutroTab'
import ShareTab from './brand/ShareTab'
import SubtitlesTab from './brand/SubtitlesTab'
import WordsTab, { type WordGroup } from './brand/WordsTab'

export type BrandTab = 'church' | 'subtitles' | 'words' | 'outro' | 'share'

/** "Gegevens", "Gegevens en Woorden", "Gegevens, Woorden en Delen". */
const said = (names: string[]) =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} en ${names[names.length - 1]}`

/** What a brand saved before sharing existed gets, instead of nothing at all. */
const NO_SHARE: ShareSettings = { shapes: [], address: 'je', hashtags: [], link: '', heading: true }

const TABS: { id: BrandTab; label: string; says: string }[] = [
  { id: 'church', label: 'Gegevens', says: 'Naam, diensttijden, Instagram en waar de diensten staan' },
  { id: 'subtitles', label: 'Ondertitels', says: 'Hoe de ondertitels in elke clip eruitzien' },
  { id: 'outro', label: 'Eindscherm', says: 'Wat er achter elke video komt' },
  { id: 'words', label: 'Woorden', says: 'Namen die het uitschrijven moet kennen' },
  { id: 'share', label: 'Delen', says: 'Formaten en de vaste regels onder elke post' },
]

interface Props {
  /** Which tab to open on, when something sent you here for one of them. */
  tab?: BrandTab
  onClose: () => void
}

/**
 * A brand holds three unrelated things that happen to belong to the same church: who it is,
 * the words it uses, and the end screen behind its videos. They used to sit on one long
 * page, where the third drowned out the first two. One tab each now, with the brand you are
 * editing named above them and the save button always in view below.
 */
export default function BrandPanel({ tab: opensOn = 'church', onClose }: Props) {
  const families = useFonts()
  // The made end screen is a file on disk; bumping this asks the browser for the new one.
  const [version, setVersion] = useState(0)
  const [tab, setTab] = useState<BrandTab>(opensOn)
  const [brands, setBrands] = useState<BrandSummary[]>([])
  const [brand, setBrand] = useState<Brand | null>(null)
  // Which tabs hold changes that are not saved yet. One save button covers all of them, so
  // the tabs say where the changes are, and the footer names them.
  const [changed, setChanged] = useState<ReadonlySet<BrandTab>>(new Set())
  const dirty = changed.size > 0
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<ReadonlySet<BrandTab> | null>(null)
  const [active, setActive] = useState<number | null>(null)
  const [logos, setLogos] = useState<LogoFile[]>([])

  const loadLogos = () => api.logos().then(setLogos).catch(() => setLogos([]))
  useEffect(() => {
    loadLogos()
  }, [])

  // Closing used to throw away whatever was not saved yet, without a word: a click beside
  // the window was enough to lose an end screen that took a quarter of an hour.
  const unsaved = useRef(false)
  useEffect(() => {
    unsaved.current = dirty
  }, [dirty])
  const close = () => {
    if (unsaved.current && !window.confirm('Je wijzigingen zijn nog niet opgeslagen. Toch sluiten?')) return
    onClose()
  }

  // The panel is long; Escape gets you out of it wherever you have scrolled to.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      if (unsaved.current && !window.confirm('Je wijzigingen zijn nog niet opgeslagen. Toch sluiten?')) return
      onClose()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])

  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e))
  const touched = (where: BrandTab) => {
    setChanged((now) => (now.has(where) ? now : new Set([...now, where])))
    setSaved(null)
  }

  const editWords = (group: WordGroup, words: string[]) => {
    setBrand((b) => (b ? { ...b, vocabulary: { ...b.vocabulary, [group]: words } } : b))
    touched('words')
  }

  const forget = (heard: string) =>
    setBrand((b) => {
      if (!b) return b
      const rest = Object.fromEntries(Object.entries(b.vocabulary.corrections).filter(([k]) => k !== heard))
      touched('words')
      return { ...b, vocabulary: { ...b.vocabulary, corrections: rest } }
    })

  const openBrand = (id: string) =>
    api
      .brand(id)
      .then((b) => {
        setBrand({ ...b, share: b.share ?? NO_SHARE })
        setChanged(new Set())
        setSaved(null)
      })
      .catch(fail)

  useEffect(() => {
    api
      .brands()
      .then((list) => {
        setBrands(list)
        const current = list.find((b) => b.active) ?? list[0]
        if (current) void openBrand(current.id)
      })
      .catch(fail)
  }, [])

  const edit = (patch: Partial<OutroConfig>) => {
    setBrand((b) => (b ? { ...b, outro: { ...b.outro, ...patch } } : b))
    touched('outro')
  }

  const editShare = (patch: Partial<ShareSettings>) => {
    setBrand((b) => (b ? { ...b, share: { ...b.share, ...patch } } : b))
    touched('share')
  }

  const editStyle = (subtitleStyle: Style) => {
    setBrand((b) => (b ? { ...b, subtitleStyle } : b))
    touched('subtitles')
  }

  // The brand is named after the church, so renaming one renames the other.
  const editChurch = (patch: Partial<ChurchInfo>) => {
    setBrand((b) => {
      if (!b) return b
      const name = patch.churchName ?? b.name
      return { ...b, name, church: { ...b.church, ...patch } }
    })
    touched('church')
  }

  const switchBrand = async (id: string) => {
    if (unsaved.current && !window.confirm('Je wijzigingen zijn nog niet opgeslagen. Toch naar een andere kerk?')) return
    setBusy(true)
    setError(null)
    try {
      await api.activateBrand(id)
      await openBrand(id)
      setBrands(await api.brands())
      announceBrandChange()
      setVersion((v) => v + 1)
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  const addBrand = async () => {
    const name = window.prompt('Naam van de andere kerk of locatie. Hij begint als kopie van deze; pas daarna aan wat anders is.')
    if (!name?.trim() || !brand) return
    setBusy(true)
    try {
      const created = await api.createBrand(name.trim(), brand.id)
      setBrands(await api.brands())
      await switchBrand(created.id)
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  const removeBrand = async () => {
    if (!brand || brands.length < 2) return
    if (!window.confirm(`"${brand.name}" verwijderen, met het eindscherm en de woorden die erbij horen?`)) return
    setBusy(true)
    try {
      const left = await api.deleteBrand(brand.id)
      setBrands(left)
      const next = left.find((b) => b.active) ?? left[0]
      if (next) await switchBrand(next.id)
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  const save = async () => {
    if (!brand) return
    setBusy(true)
    setError(null)
    try {
      let next = await api.saveBrand(brand)
      // The brand leaves the house subtitles alone (they go along to clips, see house.py),
      // so they go by their own door, after the rest.
      if (changed.has('subtitles')) next = { ...next, subtitleStyle: await api.saveHouseStyle(brand.subtitleStyle) }
      setBrand({ ...next, share: next.share ?? NO_SHARE })
      setBrands(await api.brands())
      setSaved(changed)
      setChanged(new Set())
      announceBrandChange()
      setVersion((v) => v + 1)
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  /** Left and right walk the tabs, as they do in any tab bar. */
  const stepTab = (e: React.KeyboardEvent) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const at = TABS.findIndex((t) => t.id === tab)
    const next = TABS[(at + step + TABS.length) % TABS.length].id
    setTab(next)
    document.getElementById(`brandtab-${next}`)?.focus()
  }

  const shell = (children: React.ReactNode, foot?: React.ReactNode) => (
    <div
      className="sheet"
      role="dialog"
      aria-label="Kerk en huisstijl"
      onPointerDown={(e) => e.target === e.currentTarget && close()}
    >
      <div className="sheet-box wide">
        {/* The chrome stays put and only the body scrolls, so the tabs and the save button
            are where you left them however far down a tab runs. */}
        <header className={brand ? 'with-tabs' : ''}>
          <div className="sheet-title">
            <div>
              <h2>Kerk en huisstijl</h2>
              {/* Most churches have one. The switch only shows once there is something to
                  switch between; until then it was a dropdown with one name in it, a delete
                  button that did nothing and a sentence about it, above everything else. */}
              {brand && brands.length > 1 && (
                <div className="brand-row">
                  <label htmlFor="brand" className="meta">Je werkt aan</label>
                  <select id="brand" value={brand.id} disabled={busy} onChange={(e) => switchBrand(e.target.value)}>
                    {brands.map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                  <button className="small" onClick={addBrand} disabled={busy}>+ Kerk of locatie</button>
                  <button className="small" onClick={removeBrand} disabled={busy}>Deze verwijderen</button>
                </div>
              )}
              {brand && brands.length < 2 && (
                <p className="meta brand-one">
                  Alles wat je hier instelt geldt voor elke video.{' '}
                  <button className="link" onClick={addBrand} disabled={busy}>Werk je voor meer kerken of locaties?</button>
                </p>
              )}
            </div>
            <button className="bare" onClick={close} aria-label="Sluiten">✕</button>
          </div>
          {/* Tabs that look like tabs: a row of short names along the edge of the header,
              the open one underlined. As four bordered cards with a sentence each they read
              as four buttons that would do something. */}
          {brand && (
            <div className="brand-tabs" role="tablist" aria-label="Onderdelen van het merk" onKeyDown={stepTab}>
              {TABS.map((t) => (
                <button
                  key={t.id}
                  role="tab"
                  id={`brandtab-${t.id}`}
                  aria-selected={tab === t.id}
                  aria-controls={`brandpane-${t.id}`}
                  tabIndex={tab === t.id ? 0 : -1}
                  title={t.says}
                  className={tab === t.id ? 'on' : ''}
                  onClick={() => setTab(t.id)}
                >
                  {t.label}
                  {changed.has(t.id) && <span className="unsaved" title="Nog niet opgeslagen" />}
                </button>
              ))}
            </div>
          )}
        </header>
        <div className="sheet-body" role="tabpanel" id={`brandpane-${tab}`} aria-labelledby={`brandtab-${tab}`}>
          <Mishap key={tab}>{children}</Mishap>
        </div>
        {foot}
      </div>
    </div>
  )

  if (!brand) {
    return shell(error ? <div className="error">{error}</div> : <p className="empty">Bezig met laden…</p>)
  }

  return shell(
    <>
      {tab === 'church' && <ChurchTab church={brand.church} onChange={editChurch} />}
      {tab === 'subtitles' && <SubtitlesTab style={brand.subtitleStyle} onChange={editStyle} />}
      {tab === 'words' && <WordsTab vocabulary={brand.vocabulary} onChange={editWords} onForget={forget} />}
      {tab === 'share' && <ShareTab share={brand.share} onChange={editShare} />}
      {tab === 'outro' && (
        <OutroTab
          config={brand.outro}
          church={brand.church}
          families={families}
          logos={logos}
          outroUrl={api.outroUrl(version)}
          active={active}
          onPickLine={setActive}
          onChange={edit}
          onLogosChanged={loadLogos}
          onError={fail}
          onToChurch={() => setTab('church')}
        />
      )}
    </>,
    <footer className="sheet-foot">
      <button className="primary" onClick={save} disabled={busy || !dirty}>
        {busy ? 'Bezig met opslaan…' : 'Opslaan'}
      </button>
      {error ? (
        <span className="wrong">{error}</span>
      ) : dirty ? (
        <span className="meta">
          Nog niet opgeslagen, bij {said(TABS.filter((t) => changed.has(t.id)).map((t) => t.label))}.
          {changed.size > 1 || !changed.has(tab) ? ' Opslaan bewaart ze allemaal tegelijk.' : ''}
        </span>
      ) : saved ? (
        <span className="meta">
          {saved.has('outro') || saved.has('church') ? 'Opgeslagen. Het eindscherm is opnieuw gemaakt.' : 'Opgeslagen.'}
        </span>
      ) : (
        <span className="meta">Alles staat zoals het is opgeslagen.</span>
      )}
    </footer>,
  )
}
