import { useEffect, useState } from 'react'
import { setupApi, type SetupState } from './api'
import { announceHealthChange } from './health'
import { heldForNow, holdForNow } from './remember'
import { useChurch } from './church'
import BrandPanel, { type BrandTab } from './components/BrandPanel'
import ClipEditor from './components/ClipEditor'
import ReaderPanel from './components/ReaderPanel'
import Mishap from './components/Mishap'
import Outdated from './components/Outdated'
import ServiceView from './components/ServiceView'
import SettingsMenu from './components/SettingsMenu'
import ProofPanel from './components/ProofPanel'
import StoragePanel from './components/StoragePanel'
import SystemCheck from './components/SystemCheck'
import Welcome from './components/Welcome'

type Mode = 'clip' | 'service'
const MODE_KEY = 'mode'

/** A wide recording split into parts: the whole service. */
const ServiceIcon = () => (
  <svg width="17" height="17" viewBox="0 0 17 17" fill="none" aria-hidden="true">
    <rect x="1.4" y="4.2" width="14.2" height="8.6" rx="1.6" stroke="currentColor" strokeWidth="1.4" />
    <path d="M6.1 4.2v8.6M10.9 4.2v8.6" stroke="currentColor" strokeWidth="1.4" />
  </svg>
)

/** One upright 9:16 fragment: a single clip. */
const ClipIcon = () => (
  <svg width="17" height="17" viewBox="0 0 17 17" fill="none" aria-hidden="true">
    <rect x="4.6" y="1.4" width="7.8" height="14.2" rx="1.6" stroke="currentColor" strokeWidth="1.4" />
    <path d="m7.5 6.2 3.2 2.3-3.2 2.3z" fill="currentColor" />
  </svg>
)

/** The shipped default is not a church's name and must not read as one in the bar. */
const named = (name: string | undefined) =>
  !name || name === 'Example Church' ? 'Nog niet ingesteld' : name


export default function App() {
  const [mode, setMode] = useState<Mode>(() => (heldForNow(MODE_KEY) === 'clip' ? 'clip' : 'service'))
  const [projectId, setProjectId] = useState<string | null>(null)
  const [tidying, setTidying] = useState(false)
  const [proving, setProving] = useState(false)
  const [branding, setBranding] = useState(false)
  const [choosing, setChoosing] = useState(false)
  const [brandTab, setBrandTab] = useState<BrandTab>('church')
  const [setup, setSetup] = useState<SetupState | null>(null)
  const church = useChurch()

  // Whether this church has been through the welcome yet. Until the answer is in, the page
  // stays blank: flashing the upload box at somebody and then replacing it with a welcome
  // is worse than half a second of nothing.
  useEffect(() => {
    setupApi
      .read()
      .then(setSetup)
      // A backend that cannot answer is not a reason to trap anyone on a welcome screen.
      .catch(() => setSetup({ done: true, version: '', provider: '', hasKey: true, claudeKey: true, preparing: false,
                              churchName: '', station: '', skippedStation: false, missing: [] }))
  }, [])

  // Other parts of the page can send you here, on the tab that holds what they meant.
  useEffect(() => {
    const open = (e: Event) => {
      setBrandTab(((e as CustomEvent).detail as BrandTab) ?? 'church')
      setBranding(true)
    }
    window.addEventListener('open-brand', open)
    return () => window.removeEventListener('open-brand', open)
  }, [])

  const switchMode = (next: Mode) => {
    setMode(next)
    holdForNow(MODE_KEY, next)
  }

  const openClip = (id: string) => {
    setProjectId(id)
    switchMode('clip')
  }

  /** To the service page, on the service a clip came from when there is one. */
  const toService = (serviceId?: string) => {
    if (serviceId) holdForNow('service', serviceId)
    switchMode('service')
  }

  // A model for this computer takes a while to come in, and it takes over by itself. The
  // window it was started from is long closed by then, so the page keeps an eye on it.
  const preparing = setup?.preparing ?? false
  useEffect(() => {
    if (!preparing) return
    const handle = setInterval(() => {
      setupApi.read().then((now) => {
        setSetup(now)
        if (!now.preparing) announceHealthChange()
      }).catch(() => undefined)
    }, 3000)
    return () => clearInterval(handle)
  }, [preparing])

  if (!setup) return null
  const needsKey = !setup.hasKey && !setup.preparing
  if (!setup.done) {
    return (
      <>
        <header className="appbar bare-bar">
          <div className="brand">
            <span className="logo" aria-hidden="true" />
            <div>
              <div className="name">Preekstof</div>
              <div className="church">{named(church?.churchName)}</div>
            </div>
          </div>
        </header>
        {/* Not .page: the welcome uses the whole window, not a column in the middle. */}
        <main>
          <Welcome state={setup} onDone={setSetup} />
        </main>
      </>
    )
  }

  return (
    <>
      <header className="appbar">
        <div className="brand">
          {/* The mark is one colour, so it is painted through rather than dropped in:
              purple on the dark bar would be a smudge. */}
          <span className="logo" aria-hidden="true" />
          <div>
            <div className="name">Preekstof</div>
            <div className="church">{named(church?.churchName)}</div>
          </div>
        </div>

        {/* Where you are. Two places, in the order the work goes through them: a service
            gives the moments, and a moment becomes a clip. They used to be called Hele dienst
            and Losse clip, which read as two different ways of doing the same thing, and left
            a clip cut from a service standing under "losse". */}
        <nav className="pages" aria-label="Waar wil je aan werken">
          <button
            className={mode === 'service' ? 'on' : ''}
            aria-current={mode === 'service' ? 'page' : undefined}
            title="De opname van de hele dienst: uitschrijven, momenten zoeken en kiezen"
            onClick={() => switchMode('service')}
          >
            <ServiceIcon /> Dienst
          </button>
          <span className="then" aria-hidden="true">›</span>
          <button
            className={mode === 'clip' ? 'on' : ''}
            aria-current={mode === 'clip' ? 'page' : undefined}
            title="Eén fragment: ondertitels, beeld en stijl, en de video maken"
            onClick={() => switchMode('clip')}
          >
            <ClipIcon /> Clip
          </button>
        </nav>

        <SystemCheck onProve={() => setProving(true)} onReader={() => setChoosing(true)} needsKey={needsKey} />

        {/* Things that open on top of your work and close again, folded into one menu:
            none of them is what you came to do on a Sunday. */}
        <SettingsMenu
          onBrand={() => {
            setBrandTab('church')
            setBranding(true)
          }}
          onReader={() => setChoosing(true)}
          reader={setup}
          onTidy={() => setTidying(true)}
          onAgain={() => setupApi.reopen().then(setSetup).catch(() => undefined)}
        />
      </header>
      <main className="page">
        <Outdated />
        <Mishap key={mode}>
          {mode === 'service'
            ? <ServiceView onOpenClip={openClip} onLooseClip={() => switchMode('clip')} />
            : <ClipEditor projectId={projectId} onProjectChange={setProjectId} onToService={toService} />}
        </Mishap>
      </main>
      {branding && <BrandPanel tab={brandTab} onClose={() => setBranding(false)} />}
      {choosing && <ReaderPanel state={setup} onChange={setSetup} onClose={() => setChoosing(false)} />}
      {tidying && <StoragePanel onClose={() => setTidying(false)} />}
      {proving && <ProofPanel onClose={() => setProving(false)} />}
    </>
  )
}
