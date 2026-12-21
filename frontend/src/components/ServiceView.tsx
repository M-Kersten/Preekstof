import { useEffect, useRef, useState } from 'react'
import { ApiError, serviceApi, type ClipCandidate, type Service, type ServiceSummary } from '../api'
import { useChurch } from '../church'
import { heldForNow, holdForNow, letGo, remember, remembered } from '../remember'
import { formatTime } from '../subtitleLayout'
import type { Version } from '../versions'
import ClipSuggestions from './ClipSuggestions'
import MadeClips from './MadeClips'
import Section from './Section'
import SermonPart from './SermonPart'
import ServiceTimeline from './ServiceTimeline'
import ServiceTranscript from './ServiceTranscript'
import StationServices from './StationServices'
import Report from './Report'
import Still from './Still'
import Steps from './Steps'
import Explain from './Explain'
import Option from './Option'
import Preacher from './Preacher'

const STORAGE_KEY = 'service'
const POINT_FIRST = 'pointFirst' // wait for the sermon to be pointed out before writing out
const BUSY = new Set(['fetching', 'transcribing', 'analyzing', 'processing'])
const LISTEN = 3 // seconds heard before an end or after a start when a boundary is checked
const STEPS = ['Opname binnenhalen', 'Uitschrijven', 'Momenten zoeken', 'Fragmenten kiezen', 'Clips maken']

const STATUS_LABEL: Record<Service['status'], string> = {
  created: 'Wacht op een opname',
  fetching: 'Opname wordt opgehaald',
  uploaded: 'Opname ontvangen',
  transcribing: 'Dienst wordt uitgeschreven',
  transcribed: 'Uitgeschreven',
  analyzing: 'Beste momenten worden gezocht',
  ready: 'Suggesties staan klaar',
  processing: 'Clips worden gemaakt',
  complete: 'Klaar',
  error: 'Er ging iets mis',
}

const STATUS_TEXT: Record<Service['status'], string> = {
  created: 'Plak hierboven de link naar de dienst, of sleep het bestand naar binnen.',
  fetching: 'De opname wordt binnengehaald van het adres dat je gaf. Hoe lang dat duurt hangt af van je verbinding.',
  uploaded: 'De opname is binnen. Klik op Uitschrijven om de gesproken tekst om te zetten in tekst.',
  transcribing:
    'De dienst wordt snel doorgeluisterd, genoeg om de momenten te kunnen vinden. Laat dit venster open staan; de balk hieronder laat de voortgang zien.',
  transcribed: 'De tekst is klaar, nog wat ruw. Lees hem hieronder door en knip er zelf een fragment uit, of laat de computer de beste momenten zoeken. Wat je kiest wordt straks woord voor woord opnieuw uitgeschreven.',
  analyzing: 'De dienst wordt doorgelezen op momenten die als losse video werken. Lees zelf vast mee hieronder: wat je nu uitknipt blijft staan als het zoeken klaar is.',
  ready:
    'Hieronder staan de fragmenten, de beste bovenaan, met wat je zelf knipte erboven. Beluister ze, vink aan wat je wilt gebruiken en pas zo nodig het begin en einde aan. Klik daarna onderaan op Maak clips.',
  processing: 'De gekozen fragmenten worden uit de opname geknipt, netjes uitgeschreven en op de spreker gezet. Dit duurt ongeveer een halve minuut per fragment.',
  complete: 'De clips staan klaar onder Clips van deze dienst. Open er een om de ondertitels na te kijken, het beeldkader te kiezen en de video te maken.',
  error: 'Probeer de laatste stap opnieuw. Blijft het misgaan, geef de melding hieronder dan door aan degene die de app beheert.',
}

const STEP_FOR_STATUS: Record<Service['status'], number> = {
  created: 0, fetching: 0, uploaded: 1, transcribing: 1, transcribed: 2, analyzing: 2, ready: 3, processing: 4, complete: 5, error: 0,
}

interface Props {
  onOpenClip: (projectId: string) => void
  /** For somebody who already has a short fragment and no service to cut it from. */
  onLooseClip: () => void
}

/**
 * Says what the search sends to Claude and what it costs, before the user spends anything.
 * The price in one line; how it is made up, and what leaves the building, one click away.
 */
function CostNote({ analysis }: { analysis: NonNullable<Service['analysis']> }) {
  if (analysis.provider === 'ollama') {
    return (
      <p className="cost">
        Bij <strong>Beste momenten zoeken</strong> gaat de tekst naar het model op deze computer
        ({analysis.model}). Dat kost niets en er gaat niets naar buiten.
      </p>
    )
  }
  // A sermon almost always fits in one call. Saying so is the difference between a volunteer
  // who waits a minute and one who wonders whether the app has hung.
  const pieces = analysis.windows === 1 ? 'in \u00e9\u00e9n keer' : `in ${analysis.windows} stukken`
  return (
    <div className="cost">
      <span className="says">
        Bij <strong>Beste momenten zoeken</strong> gaat alleen de tekst naar Claude. Dat kost rond
        de <strong>{'€\u00a0'}{analysis.costEur.toFixed(2).replace('.', ',')}</strong>.
      </span>
      <Explain label="Wat gaat er precies naar buiten?">
        <p>
          Ongeveer {analysis.tokens.toLocaleString('nl-NL')} tokens met {analysis.model}, {pieces}
          {analysis.skippedMinutes > 0 && <>; {analysis.skippedMinutes} minuten zang en afkondigingen blijven thuis</>}.
          De video en het geluid blijven op deze computer.
        </p>
        <Privacy />
      </Explain>
    </div>
  )
}

/**
 * The short version, where somebody is already reading about what goes out.
 *
 * Folded shut on purpose. A volunteer cutting a clip does not need this every Sunday, and a
 * church council deciding whether to allow the app at all needs more than four sentences,
 * which is what the link is for. What it must not be is absent: the honest answer here is a
 * good one, and it is only a weakness while nobody has written it down.
 */
const Privacy = () => (
  <>
    <p>
      Alleen de uitgeschreven tekst van de preek, naar Anthropic, met jullie eigen sleutel.
      Nooit beeld of geluid. Onder de zakelijke voorwaarden van de API wordt die tekst niet
      gebruikt om modellen te trainen. Naar de maker van deze app gaat niets; er zit geen
      telemetrie in.
    </p>
    <p>
      Let op wat er in zo&apos;n tekst kan staan. Noemt de voorganger tijdens de preek de naam
      van iemand die ziek is, dan gaat die naam mee. Wil de kerk dat niet, dan houdt{' '}
      <code>LLM_PROVIDER=ollama</code> in <code>config.env</code> alles binnen het gebouw.
    </p>
    <p>
      <a href="/privacy" target="_blank" rel="noreferrer">De hele pagina, om aan de kerkenraad te geven ↗</a>
    </p>
  </>
)

export default function ServiceView({ onOpenClip, onLooseClip }: Props) {
  const [service, setService] = useState<Service | null>(null)
  const [uploading, setUploading] = useState<number | null>(null)
  // Most churches already publish the service somewhere, so the link is the shorter way
  // in. A church that told the welcome it does not opens on the file tab instead.
  const [how, setHow] = useState<'link' | 'file'>('link')
  const picked = useRef(false)
  const [link, setLink] = useState('')
  const [earlier, setEarlier] = useState<ServiceSummary[]>([])
  const church = useChurch()
  const [offline, setOffline] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const autoChain = useRef(false)
  // Somebody who points out the sermon first has less written out, and waits less. On unless
  // somebody switched it off: a pilot church fetched a service from Kerkdienstgemist, wanted
  // to pick the sermon out of it, and watched the whole service being written out instead.
  // Kept between Sundays: whoever wants it this week wants it next week.
  const [pointFirst, setPointFirst] = useState(() => remembered(POINT_FIRST) !== '0')
  // The same choice where the chain can read it, and whether the chain is standing still for
  // it. Once it waits it keeps waiting: unticking the box is about next Sunday, and should
  // not set this recording off under somebody's hands.
  const waitFirst = useRef(pointFirst)
  const holding = useRef(false)
  const choosePointFirst = (on: boolean) => {
    setPointFirst(on)
    waitFirst.current = on
    remember(POINT_FIRST, on ? '1' : '0')
  }
  const dirty = useRef(false)
  // One player for the whole page: reading the transcript and listening to a fragment are
  // the same seat, and two <video> elements on one recording is one too many.
  const videoRef = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState<string | null>(null)
  const [time, setTime] = useState(0)
  const [tab, setTab] = useState<'moments' | 'text'>('text')
  // The settings of a service that already has fragments, folded open for a moment.
  const [tune, setTune] = useState(false)
  // The clips that were there when making more began, so the new ones can be pointed out.
  const madeBefore = useRef<Set<string> | null>(null)
  const [fresh, setFresh] = useState<Set<string>>(new Set())
  const madeRef = useRef<HTMLDivElement>(null)

  const fail = (e: unknown) => {
    if (e instanceof ApiError && e.offline) {
      setOffline(true)
      return
    }
    setOffline(false)
    setError(e instanceof Error ? e.message : String(e))
  }

  const adopt = (s: Service) => {
    setService(s)
    holdForNow(STORAGE_KEY, s.id)
  }

  // Restore the last service after a reload.
  useEffect(() => {
    const saved = heldForNow(STORAGE_KEY)
    if (!saved) return
    serviceApi.get(saved).then(setService).catch(() => letGo(STORAGE_KEY))
  }, [])

  // What is there to go back to. Asked again whenever you are between services, so one you
  // just put away shows up in the list right below.
  useEffect(() => {
    if (service?.sourceVideo) return
    let alive = true
    serviceApi.recent().then((list) => alive && setEarlier(list)).catch(() => alive && setEarlier([]))
    return () => {
      alive = false
    }
  }, [service?.sourceVideo, service?.id])

  // Poll while a job runs; chain transcribe -> analyze automatically after an upload.
  useEffect(() => {
    if (!service) return
    if (BUSY.has(service.status)) {
      // A few missed polls are a hiccup, not a failure: the work carries on in the app itself.
      let misses = 0
      const handle = setInterval(() => {
        serviceApi
          .status(service.id)
          .then((s) => {
            misses = 0
            setOffline(false)
            // While a job runs the small payload is enough; when it is over, load everything once.
            if (BUSY.has(s.status)) {
              setService((prev) => (prev ? { ...prev, status: s.status, error: s.error, warning: s.warning, job: s.job } : prev))
            } else {
              serviceApi.get(service.id).then(setService).catch(fail)
            }
          })
          .catch((e) => {
            misses += 1
            if (misses >= 3) fail(e)
          })
      }, 2000)
      return () => clearInterval(handle)
    }
    if (autoChain.current && service.status === 'uploaded') {
      // Asked to point out the sermon first: the chain waits at this step and picks up
      // again when Uitschrijven is clicked. A recording that already is the sermon on its
      // own (short, or said to be) has nothing to point out, so that one goes on.
      if (holding.current) return
      if (waitFirst.current && !service.sermonAlone) holding.current = true
      else serviceApi.transcribe(service.id).then(setService).catch(fail)
    } else if (autoChain.current && service.status === 'transcribed') {
      autoChain.current = false
      serviceApi.analyze(service.id).then(setService).catch(fail)
    }
  }, [service])

  // Which side you land on when a service opens: the fragments when there already are
  // some, the text when there are not. After that the tabs only move when you click one.
  // Being pulled away mid-selection because the search happened to finish is no help.
  useEffect(() => {
    setTab(service && service.candidates.length > 0 ? 'moments' : 'text')
    setPlaying(null)
    setTime(0)
    setTune(false)
    setFresh(new Set())
    madeBefore.current = null
  }, [service?.id])

  // Making the clips is over: put the new ones in front of you, wherever you had scrolled to.
  useEffect(() => {
    if (!service || !madeBefore.current || BUSY.has(service.status)) return
    const before = madeBefore.current
    madeBefore.current = null
    const added = service.clips.filter((c) => !before.has(c.projectId)).map((c) => c.projectId)
    if (added.length === 0) return
    setFresh(new Set(added))
    requestAnimationFrame(() => madeRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }, [service])

  // The stretch the player is playing for a fragment, and where it has to stop. timeupdate
  // only comes four times a second, which would let a quarter of a second past the cut be
  // heard: exactly the bit somebody is listening for. So it is watched every frame as well.
  const range = useRef<{ from: number; to: number } | null>(null)
  const [until, setUntil] = useState<number | null>(null)
  const stopAtCut = (v: HTMLVideoElement) => {
    const r = range.current
    if (!r) return false
    if (v.currentTime < r.from - 0.5 || v.currentTime > r.to + 0.5) {
      range.current = null // somebody went elsewhere in the recording themselves
      return false
    }
    if (v.currentTime < r.to) return false
    v.pause()
    v.currentTime = r.to
    range.current = null
    return true
  }
  const watch = () => {
    const v = videoRef.current
    if (!v || v.paused || !range.current) return
    if (!stopAtCut(v)) requestAnimationFrame(watch)
  }
  const playRange = (from: number, to: number) => {
    const v = videoRef.current
    if (!v) return
    range.current = { from, to }
    setUntil(to)
    v.currentTime = from
    void v.play().then(() => requestAnimationFrame(watch)).catch(() => undefined)
  }

  const preview = (cand: ClipCandidate) => {
    const v = videoRef.current
    if (!v) return
    if (playing === cand.id && !v.paused) {
      v.pause()
      return
    }
    setPlaying(cand.id)
    playRange(cand.start, cand.end)
  }

  /** The last seconds up to an end, or the first from a start: what the clip will sound like there. */
  const listen = (cand: ClipCandidate, edge: 'start' | 'end', at: number) => {
    setPlaying(cand.id)
    if (edge === 'end') playRange(Math.max(cand.start, at - LISTEN), at)
    else playRange(at, Math.min(cand.end, at + LISTEN))
  }

  /** From the timeline: play it, and put the card it belongs to in front of you. */
  const jump = (cand: ClipCandidate) => {
    setTab('moments')
    preview(cand)
    requestAnimationFrame(() =>
      document.getElementById(`f-${cand.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
  }

  /**
   * A fragment somebody cut out of the transcript. Saved straight away rather than on the
   * usual debounce: it is a deliberate act, and the answer carries both the name the server
   * gave it and anything the search turned up while this was in flight.
   */
  const cut = async (candidate: ClipCandidate) => {
    if (!service) return
    const own = service.candidates.filter((c) => c.source === 'self')
    const found = service.candidates.filter((c) => c.source !== 'self')
    const wanted = [...own, candidate, ...found]
    setService({ ...service, candidates: wanted })
    dirty.current = false
    try {
      const saved = await serviceApi.saveCandidates(service.id, wanted)
      setService((prev) => (prev ? { ...prev, candidates: saved } : prev))
    } catch (e) {
      fail(e)
    }
  }

  // Follows the church until somebody picks a tab themselves: a number filled in later, in
  // the brand window, brings the list of services back without a reload.
  useEffect(() => {
    if (picked.current || church === null) return
    setHow(church.kerkdienstgemistStation.trim() ? 'link' : 'file')
  }, [church])

  const upload = async (file: File) => {
    setError(null)
    setUploading(0)
    try {
      const s = service && !service.sourceVideo ? service : await serviceApi.create()
      autoChain.current = true
      holding.current = false
      adopt(await serviceApi.upload(s.id, file, setUploading))
    } catch (e) {
      fail(e)
      autoChain.current = false
    } finally {
      setUploading(null)
    }
  }

  const fetchFrom = async (url: string) => {
    if (!url.trim()) return
    setError(null)
    try {
      const s = service && !service.sourceVideo ? service : await serviceApi.create()
      autoChain.current = true
      holding.current = false
      adopt(await serviceApi.link(s.id, url.trim()))
      setLink('')
    } catch (e) {
      fail(e)
      autoChain.current = false
    }
  }

  /**
   * Put the current service away so another can be picked. Nothing is deleted: it comes
   * back under "Verder met een dienst". Work that is still running is stopped first, because
   * waiting out a half-minute stop and then pressing this again is two steps too many.
   */
  const pickAnother = async () => {
    if (service && BUSY.has(service.status)) {
      if (!window.confirm(`"${service.title}" is nog bezig. Stoppen en een andere dienst kiezen?`)) return
      try {
        await serviceApi.stop(service.id)
      } catch (e) {
        fail(e)  // it kept running, so leave it in view rather than pretend otherwise
        return
      }
    }
    setService(null)
    setError(null)
    setLink('')
    autoChain.current = false
    holding.current = false
    dirty.current = false
    letGo(STORAGE_KEY)
  }

  const openEarlier = (id: string) => {
    setError(null)
    serviceApi.get(id).then(adopt).catch(fail)
  }

  /** Throw away one version of a fragment, after asking: the clip and its video go with it. */
  const removeClip = async (version: Version, title: string) => {
    if (!service) return
    const which = version.latest ? 'De nieuwste versie' : `Versie ${version.number}`
    if (!window.confirm(`${which} van "${title}" weggooien? De clip is dan weg, met de ondertitels en een video die je ervan maakte.`)) return
    setError(null)
    try {
      const answer = await serviceApi.removeClip(service.id, version.projectId)
      // Fragment edits still waiting to be saved stay as they are on screen.
      setService((now) => (now && dirty.current ? { ...answer, candidates: now.candidates } : answer))
    } catch (e) {
      fail(e)
    }
  }

  const run = (action: (id: string) => Promise<Service>) => {
    if (!service) return
    setError(null)
    action(service.id).then(setService).catch(fail)
  }

  /**
   * Stop what is running, and with it whatever was going to follow by itself. Stopping the
   * writing out put the service back at "opname ontvangen", which is exactly where the chain
   * starts the writing out: it began again at once, and Stoppen looked broken.
   */
  const stop = () => {
    autoChain.current = false
    run(serviceApi.stop)
  }

  // Candidate edits (selection, boundaries) are saved with a short debounce.
  const changeCandidates = (candidates: ClipCandidate[]) => {
    if (!service) return
    dirty.current = true
    setService({ ...service, candidates })
  }
  useEffect(() => {
    if (!service || !dirty.current) return
    const handle = setTimeout(() => {
      dirty.current = false
      setSaving(true)
      serviceApi
        .saveCandidates(service.id, service.candidates)
        // The search can land while this is in flight. The answer already has both lists in
        // it, so take that rather than the half of it this browser knew about.
        .then((saved) => setService((prev) =>
          prev && saved.length !== prev.candidates.length ? { ...prev, candidates: saved } : prev))
        .catch(fail)
        .finally(() => setSaving(false))
    }, 500)
    return () => clearTimeout(handle)
  }, [service])

  const processSelected = async () => {
    if (!service) return
    setError(null)
    try {
      await serviceApi.saveCandidates(service.id, service.candidates)
      dirty.current = false
      madeBefore.current = new Set(service.clips.map((c) => c.projectId))
      setService(await serviceApi.processSelected(service.id))
    } catch (e) {
      fail(e)
    }
  }

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragging(false)
    const file = e.dataTransfer.files[0]
    if (file) void upload(file)
  }

  const busy = service ? BUSY.has(service.status) : false
  // Only making the clips actually locks the list: it walks the fragments as it goes, so
  // changing them underneath would lose one. While the search runs, cutting your own is
  // the whole point of those minutes.
  const locked = service?.status === 'processing'
  const hasVideo = Boolean(service?.sourceVideo && service.sourceInfo)
  const selectedCount = service?.candidates.filter((c) => c.selected).length ?? 0
  const own = service?.candidates.filter((c) => c.source === 'self') ?? []
  const proposed = service?.candidates.filter((c) => c.shortlisted && c.source !== 'self') ?? []
  const extra = service?.candidates.filter((c) => !c.shortlisted) ?? []
  const nowPlaying = service?.candidates.find((c) => c.id === playing)
  const sentences = service?.transcriptData?.segments.length ?? 0
  const progress = service?.job ? Math.round(service.job.progress * 100) : null
  const stopping = Boolean(service?.job?.message?.startsWith('Bezig met stoppen'))
  // While a recording is being fetched there is nothing to choose; the card below says what
  // is happening. Once one is in, the card has the way back out.
  const showSource = !hasVideo && !busy
  const waitsForPart = Boolean(service && hasVideo && service.status === 'uploaded' && !service.transcript
    && pointFirst && !service.sermonAlone)
  // The button says how much is going to be written out, so a click on it is never a surprise.
  const writeOut = service?.part ? 'Preek uitschrijven' : service?.sermonAlone ? 'Uitschrijven' : 'Hele opname uitschrijven'
  const sayNow = !service
    ? ''
    : waitsForPart
      ? 'De opname is binnen. Zoek hieronder waar de preek begint en waar hij eindigt, en klik dan op Preek uitschrijven.'
      : service.status === 'uploaded' && !service.transcript
        ? `De opname is binnen. Klik op ${writeOut} om de gesproken tekst om te zetten in tekst.`
        : STATUS_TEXT[service.status]
  // Asked before the recording comes in, and while it does: what follows depends on it.
  const pointChoice = (
    <Option
      className="point-first"
      checked={pointFirst}
      onChange={choosePointFirst}
      title="Zelf de preek aanwijzen"
      says={pointFirst
        ? 'Zodra de opname binnen is, wacht de app tot jij het begin en het einde van de preek aanklikt. Alleen dat deel wordt uitgeschreven.'
        : 'Zodra de opname binnen is, wordt de hele dienst uitgeschreven.'}
    >
      Uitschrijven is het langste wachten, en buiten de preek zit zelden een clip. Bij een dienst
      van anderhalf uur met een preek van een half uur is het uitschrijven in een derde van de
      tijd klaar. Een opname korter dan drie kwartier is meestal alleen de preek: die wordt
      meteen uitgeschreven.
    </Option>
  )
  // Why the switch below is on without anybody touching it.
  const partial = service ? (service.transcript ? service.heard : service.part) !== null : false
  // Once there are fragments the work is in the list, and the card shrinks to the line that
  // says which service this is. What it held is one click away, for the Sunday something
  // has to be written out or searched again.
  const compact = Boolean(hasVideo && service && service.candidates.length > 0 && service.status !== 'error')
  const settings = Boolean(service && hasVideo && !busy && (!compact || tune))
  // A service you are in: its recording is in, or on its way. A link that failed puts you
  // back on the start page, with what went wrong above the choices.
  const opened = Boolean(service && (hasVideo || service.status === 'fetching'))
  // The services from the church's own page that are already in, by the address they came from.
  const fetched = Object.fromEntries(earlier.filter((s) => s.link).map((s) => [s.link!, { id: s.id, preacher: s.preacher }]))
  const tally = [
    own.length > 0 ? `${own.length} zelf geknipt` : '',
    `${proposed.length} voorgesteld`,
    extra.length > 0 ? `${extra.length} ook gevonden` : '',
  ].filter(Boolean).join(' · ')

  return (
    <div>
      {/* Once a service is open, the way back to the others stands where you look first.
          It used to be a small button in the corner of the card, and finding another
          service meant knowing it was there. */}
      {opened ? (
        <nav className="crumbs" aria-label="Waar je bent">
          <button className="link" onClick={pickAnother}>← Alle diensten</button>
          <span aria-hidden="true">/</span>
          <span className="here">{hasVideo ? service!.title : 'Nieuwe dienst'}</span>
        </nav>
      ) : (
        <header className="page-head">
          <h1>Kies een dienst</h1>
          <p>
            Begin met de opname van de hele dienst. De computer schrijft hem uit en zoekt de
            momenten die als korte video werken. Jij luistert ze na en kiest wat een clip wordt.
          </p>
          <p className="aside">
            Heb je al een kort stuk video klaarstaan, zonder dienst eromheen?{' '}
            <button className="link" onClick={onLooseClip}>Ga dan meteen naar Clip</button>
          </p>
        </header>
      )}

      {showSource && uploading === null && (
        <Earlier services={earlier} disabled={busy} onOpen={openEarlier} />
      )}

      <Steps steps={STEPS} current={service && hasVideo ? STEP_FOR_STATUS[service.status] : 0} />

      {offline && <div className="offline">Geen verbinding met de app. Staat het zwarte venster nog open? Het werk gaat daar gewoon door; zodra de verbinding terug is, zie je de voortgang weer.</div>}
      {error && (
        <div className="error">
          {error}
          <Report trouble={error} service={service?.id} small />
        </div>
      )}

      {showSource && uploading === null && earlier.length > 0 && (
        <h2 className="start-title">Of haal een nieuwe dienst binnen</h2>
      )}

      {showSource && uploading === null && (
        <div className="seg source-pick">
          <button className={how === 'link' ? 'on' : ''} onClick={() => { picked.current = true; setHow('link') }}>Link naar de dienst</button>
          <button className={how === 'file' ? 'on' : ''} onClick={() => { picked.current = true; setHow('file') }}>Bestand van deze computer</button>
        </div>
      )}

      {/* Above the list, so it is read before Ophalen is clicked rather than found afterwards. */}
      {showSource && pointChoice}

      {showSource && how === 'link' && uploading === null && (
        <>
          <StationServices
            key={church?.kerkdienstgemistStation ?? ''}
            station={church?.kerkdienstgemistStation ?? ''}
            disabled={busy}
            onPick={fetchFrom}
            fetched={fetched}
            onOpen={openEarlier}
          />
          <div className="paste">
            <label htmlFor="link"><strong>Of plak het adres van een dienst</strong></label>
            <div className="row">
              <input
                id="link"
                type="url"
                value={link}
                disabled={busy}
                placeholder="https://kerkdienstgemist.nl/stations/…/events/recording/…"
                onChange={(e) => setLink(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && fetchFrom(link)}
              />
              <button className="primary" disabled={busy || !link.trim()} onClick={() => fetchFrom(link)}>Ophalen</button>
            </div>
            <div className="hint">
              <span className="says">Kerkdienstgemist, YouTube, Vimeo, Facebook of een directe link naar een mp4.</span>
              <Explain>
                Bij Kerkdienstgemist plak je het adres van de dienst zoals het in je adresbalk staat.
                Lukt het met een andere site niet, download de opname daar dan en gebruik het tabblad
                Bestand van deze computer.
              </Explain>
            </div>
          </div>
        </>
      )}

      {((showSource && how === 'file') || uploading !== null) && (
        <label
          className={`drop ${dragging ? 'active' : ''}`}
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <input type="file" accept="video/*,.mp4,.mov,.m4v,.mkv,.webm" disabled={uploading !== null || busy} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          {uploading !== null ? (
            <span className="uploading">
              <strong>Bezig met uploaden…</strong>
              <span className="bar"><span style={{ display: 'block', height: '100%', background: 'var(--purple)', width: `${Math.round(uploading * 100)}%` }} /></span>
              <span className="meta">{Math.round(uploading * 100)}%</span>
            </span>
          ) : (
            <>
              <strong>Sleep hier de opname van de hele dienst, of klik om een bestand te kiezen</strong>
              <span className="hint">
                {pointFirst
                  ? 'Daarna wijs je aan waar de preek zit, en loopt het vanzelf door: uitschrijven, en dan zoeken naar bruikbare momenten.'
                  : 'Daarna loopt het vanzelf door: uitschrijven, en dan zoeken naar bruikbare momenten.'}
              </span>
            </>
          )}
        </label>
      )}

      {service && (hasVideo || service.status === 'fetching' || service.status === 'error') && (
        <>
          <section className={`card service-card ${compact ? 'compact' : ''}`}>
            <header className="service-head">
              {hasVideo && service.posterUrl && <Still src={service.posterUrl} />}
              <div className="who">
                <h2>{hasVideo ? service.title : service.status === 'error' ? 'Deze link werkte niet' : STATUS_LABEL[service.status]}</h2>
                {hasVideo && (
                  <span className="meta">
                    <Preacher
                      key={service.id}
                      serviceId={service.id}
                      preacher={service.preacher}
                      onSaved={(preacher) => setService((now) => (now ? { ...now, preacher } : now))}
                      onError={fail}
                    />
                    {' · '}
                    {formatTime(service.sourceInfo!.duration)} · {service.sourceInfo!.width}×{service.sourceInfo!.height}
                  </span>
                )}
              </div>
              {/* Without a recording the heading already says the state; twice is once too many. */}
              {hasVideo && (
                <div className="head-side">
                  <div className={`state ${service.status === 'ready' || service.status === 'complete' ? 'ok' : ''} ${service.status === 'error' ? 'bad' : ''}`}>
                    {busy && <span className="spinner" />}
                    {STATUS_LABEL[service.status]}
                    {saving ? ' · opslaan' : ''}
                  </div>
                  <div className="head-acts">
                    {/* Not "Instellingen": that is the menu in the bar, for the whole app. */}
                    {compact && !busy && (
                      <button className="small" aria-expanded={tune} onClick={() => setTune(!tune)}>
                        Opties voor deze dienst {tune ? '▴' : '▾'}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </header>
            {/* Without a recording the failure is the link's, and its own message says more
                than the general "try the last step again" would. With fragments in the list
                below, the list says what to do. */}
            {(hasVideo || service.status !== 'error') && !compact && (
              <p className="say">{sayNow}</p>
            )}
            {/* A long download is time enough to change your mind about what follows it. */}
            {service.status === 'fetching' && pointChoice}
            {service.status === 'error' && (
              <div className="error" style={{ marginTop: '0.8rem', marginBottom: 0 }}>
                {service.error}
                <Report trouble={service.error ?? ''} service={service.id} small />
              </div>
            )}
            {service.warning && <div className="warning">{service.warning}</div>}
            {busy && stopping && <p className="hint">Stoppen kan een halve minuut duren; de app maakt het huidige stukje eerst af.</p>}
            {/* Making the clips reports in the dock, which is on screen wherever you have
                scrolled to; two bars saying the same thing is one too many. */}
            {busy && service.status !== 'processing' && (
              <div className={`progress ${progress ? 'busy' : 'waiting'}`}>
                <div className="bar"><div style={{ width: `${progress ?? 0}%` }} /></div>
                <div className="label">
                  <span>{service.job?.message ?? STATUS_LABEL[service.status]}</span>
                  <span>
                    {progress ? `${progress}%` : ''}
                    <button
                      className="bare small"
                      style={{ marginLeft: '0.6rem' }}
                      disabled={stopping}
                      onClick={stop}
                    >
                      {stopping ? 'Stoppen…' : 'Stoppen'}
                    </button>
                  </span>
                </div>
              </div>
            )}
            {settings && (
              <div className="service-settings">
                {/* First, because while the app waits for it this is the thing to do. */}
                <SermonPart
                  key={service.id}
                  service={service}
                  startOpen={!service.transcript && (pointFirst || service.part !== null)}
                  wait={pointFirst}
                  onWait={choosePointFirst}
                  onChange={setService}
                  onError={fail}
                />
                {!service.transcript && (
                  <div className="fields about">
                    <label htmlFor="sermonTitle">Waar gaat het over?</label>
                    <input
                      id="sermonTitle"
                      defaultValue={service.sermonTitle}
                      placeholder="Rust in een druk leven"
                      onBlur={(e) => serviceApi.setAbout(service.id, e.target.value, service.series).then(setService).catch(fail)}
                    />
                    <label htmlFor="sermonSeries">Serie</label>
                    <input
                      id="sermonSeries"
                      defaultValue={service.series}
                      placeholder="Onderweg"
                      onBlur={(e) => serviceApi.setAbout(service.id, service.sermonTitle, e.target.value).then(setService).catch(fail)}
                    />
                    <p className="hint span">Niet verplicht. Helpt de computer bij het uitschrijven en bij het kiezen.</p>
                  </div>
                )}
                <Option
                  checked={service.accurate}
                  onChange={(on) => serviceApi.setAccuracy(service.id, on).then(setService).catch(fail)}
                  title="Nauwkeuriger uitschrijven"
                  says="Beter met namen en moeilijke woorden."
                >
                  Het grotere model luistert alleen naar de fragmenten die je kiest. Dat kost seconden,
                  en niet het uur dat het over de hele dienst zou kosten.
                </Option>
                {/* Somebody who cut the sermon out beforehand gives the app no welcome, singing or
                    notices to recognise. Looking for them anyway took the opening and the close
                    of the sermon for the welcome and the blessing, and left those out. */}
                <Option
                  checked={service.sermonAlone}
                  onChange={(on) => serviceApi.setSermonOnly(service.id, on).then(setService).catch(fail)}
                  title="Deze opname is alleen de preek"
                  says={
                    <>
                      Alles telt dan als preek.
                      {service.sermonOnly === null && service.sermonAlone && (partial
                        ? ' Staat aan omdat alleen de preek wordt uitgeschreven.'
                        : ' Staat aan omdat de opname korter is dan drie kwartier.')}
                      {service.candidates.length > 0 && ' Zoek daarna opnieuw om het mee te laten tellen.'}
                    </>
                  }
                >
                  Er wordt dan niet gezocht naar welkom, zang en mededelingen. Knipte je de preek er
                  vooraf zelf al uit, zet dit dan aan: anders houdt de computer het begin en het
                  einde van de preek voor het welkom en de zegen, en laat die weg.
                </Option>
                <div className="acts" style={{ marginTop: '1rem' }}>
                  {!service.transcript && <button className="primary" onClick={() => run(serviceApi.transcribe)}>{writeOut}</button>}
                  {service.transcript && service.candidates.length === 0 && (
                    <button className="primary" onClick={() => run(serviceApi.analyze)}>Beste momenten zoeken</button>
                  )}
                  {service.transcript && service.candidates.length > 0 && (
                    <button onClick={() => run(serviceApi.analyze)}>Opnieuw zoeken</button>
                  )}
                  {service.transcript && <button onClick={() => run(serviceApi.transcribe)}>Opnieuw uitschrijven</button>}
                </div>
                {service.transcript && service.analysis && <CostNote analysis={service.analysis} />}
              </div>
            )}
          </section>

          {service.clips.length > 0 && (
            <div ref={madeRef} className="made-anchor">
              <Section
                className="made-clips"
                title="Clips van deze dienst"
                intro="Open een clip om de ondertitels na te kijken, het beeld te kiezen en de video te maken."
              >
                <MadeClips
                  clips={service.clips}
                  candidates={service.candidates}
                  disabled={service.status === 'processing'}
                  fresh={fresh}
                  onOpen={onOpenClip}
                  onRemove={removeClip}
                />
              </Section>
            </div>
          )}

          {service.transcript && (
            <Section
              title="De dienst"
              intro="Luister mee en kies. Een eigen fragment knip je uit de hele tekst."
              aside={service.candidates.length > 0 ? <span className="meta">{tally}</span> : undefined}
            >
              <div className="review">
                {/* The player stays beside the list: listening to the fifth fragment should
                    not mean scrolling back up to where the sound comes from. */}
                <div className="review-side">
                  <ServiceTimeline service={service} time={time} playing={playing} onPick={jump} />
                  {service.heard && (
                    <p className="meta heard-note">
                      Alleen de preek is uitgeschreven, van {formatTime(service.heard.start)} tot {formatTime(service.heard.end)}.
                      De rest van de opname is grijs in de balk.
                    </p>
                  )}
                  <div className="player">
                    <video
                      ref={videoRef}
                      src={serviceApi.sourceUrl(service.id)}
                      preload="metadata"
                      playsInline
                      controls
                      onTimeUpdate={(e) => {
                        setTime(e.currentTarget.currentTime)
                        stopAtCut(e.currentTarget)
                      }}
                    />
                    <p className="meta" style={{ marginTop: '0.35rem' }}>
                      {nowPlaying
                        ? `${nowPlaying.title} speelt · stopt om ${formatTime(until ?? nowPlaying.end)}`
                        : 'Klik op een balkje hierboven, of op een zin in de tekst.'}
                    </p>
                  </div>
                </div>

                <div className="review-main">
                  <div className="seg tabs">
                    <button className={tab === 'moments' ? 'on' : ''} onClick={() => setTab('moments')}>
                      Fragmenten
                      {service.candidates.length > 0 && <span className="count">{service.candidates.length}</span>}
                    </button>
                    <button className={tab === 'text' ? 'on' : ''} onClick={() => setTab('text')}>
                      Hele tekst
                      <span className="count">{sentences}</span>
                    </button>
                  </div>

                  {tab === 'moments' ? (
                    <ClipSuggestions
                      service={service}
                      playing={playing}
                      disabled={locked}
                      onPreview={preview}
                      onListen={listen}
                      onChange={changeCandidates}
                      onOpenClip={onOpenClip}
                    />
                  ) : (
                    <ServiceTranscript
                      service={service}
                      video={videoRef}
                      time={time}
                      disabled={locked}
                      onCut={cut}
                    />
                  )}
                </div>
              </div>
            </Section>
          )}

          {/* Only what is still to do sits down here: the choice, and the wait while it is
              made. The clips themselves have their own list above, where they stay. */}
          {service.candidates.length > 0 && (service.status === 'processing' || selectedCount > 0 || service.clips.length === 0) && (
            <div className="dock">
              {service.status === 'processing' ? (
                <div className={`progress dock-busy ${progress ? 'busy' : 'waiting'}`}>
                  <div className="bar"><div style={{ width: `${progress ?? 0}%` }} /></div>
                  <div className="label">
                    <span>{service.job?.message ?? 'Clips worden gemaakt'}</span>
                    <span>
                      {progress ? `${progress}%` : ''}
                      <button
                        className="bare small"
                        style={{ marginLeft: '0.6rem' }}
                        disabled={stopping}
                        onClick={stop}
                      >
                        {stopping ? 'Stoppen…' : 'Stoppen'}
                      </button>
                    </span>
                  </div>
                </div>
              ) : (
                <div className="row">
                  <span>
                    {selectedCount === 0
                      ? 'Vink de fragmenten aan die een clip moeten worden'
                      : selectedCount === 1 ? '1 fragment gekozen' : `${selectedCount} fragmenten gekozen`}
                    {busy && selectedCount > 0 && <span className="meta"> · wacht tot het zoeken klaar is</span>}
                  </span>
                  <button className="primary" disabled={busy || selectedCount === 0} onClick={processSelected}>
                    {selectedCount === 0 ? 'Maak clips' : selectedCount === 1 ? 'Maak 1 clip' : `Maak ${selectedCount} clips`}
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}

const SHORT: Partial<Record<Service['status'], string>> = {
  uploaded: 'nog niet uitgeschreven',
  transcribed: 'uitgeschreven',
  ready: 'momenten gevonden',
  complete: 'clips gemaakt',
  error: 'liep vast',
}

/** What a service is worth coming back for, in one line. */
function tells(s: ServiceSummary): string {
  const bits: string[] = []
  if (s.duration) bits.push(`${Math.round(s.duration / 60)} min`)
  if (s.clips > 0) bits.push(`${s.clips} clip${s.clips === 1 ? '' : 's'} gemaakt`)
  else if (s.moments > 0) bits.push(`${s.moments} momenten gevonden`)
  else if (SHORT[s.status]) bits.push(SHORT[s.status]!)
  if (!s.hasFootage) bits.push('opname opgeruimd')
  return bits.join(' · ')
}

/**
 * The services worked on before. Putting one away to start another should not mean losing
 * it: the text cost half an hour and the found moments cost money, so they stay one click
 * away for as long as they are on disk.
 */
function Earlier({ services, disabled, onOpen }: {
  services: ServiceSummary[]
  disabled: boolean
  onOpen: (id: string) => void
}) {
  // A row, not a wall: the newest few, and the rest when asked for.
  const [all, setAll] = useState(false)
  if (services.length === 0) return null
  const shown = all ? services : services.slice(0, FEW)
  return (
    <div className="earlier">
      <h2 className="start-title">Verder met een dienst</h2>
      <div className="chips">
        {shown.map((s) => (
          <button
            key={s.id}
            className="chip"
            disabled={disabled}
            title={`${s.title} · ${new Date(s.createdAt).toLocaleDateString('nl-NL')}`}
            onClick={() => onOpen(s.id)}
          >
            <Still src={s.poster} />
            <span className="what">
              <strong>{s.title}</strong>
              {s.preacher && <span className="preacher">{s.preacher}</span>}
              <span className="meta">{tells(s)}</span>
            </span>
          </button>
        ))}
        {services.length > FEW && (
          <button className="chip more" onClick={() => setAll(!all)}>
            {all ? 'Minder tonen' : `Alle ${services.length} tonen`}
          </button>
        )}
      </div>
      <p className="hint">Elke dienst blijft hier staan tot je hem weggooit, bij Instellingen onder Ruimte vrijmaken.</p>
    </div>
  )
}

const FEW = 4
