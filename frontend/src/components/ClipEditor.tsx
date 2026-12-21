import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, api, type CropWindow, type Hook, type LookPart, type MusicSettings, type Project, type RenderStatus, type Segment, type ShapeKey, type ShareSettings, type Style, type Watermark } from '../api'
import { useChurch } from '../church'
import { cssFilter } from '../look'
import { heldForNow, holdForNow, letGo } from '../remember'
import DeliveryPanel from './DeliveryPanel'
import FramingPanel from './FramingPanel'
import HookPanel from './HookPanel'
import LogoPanel from './LogoPanel'
import MusicPanel from './MusicPanel'
import RenderControls from './RenderControls'
import StylePanel from './StylePanel'
import SubtitleEditor from './SubtitleEditor'
import WordSuggestions from './WordSuggestions'
import VideoPreview, { type PreviewHandle } from './VideoPreview'

const IDLE: RenderStatus = { status: 'idle', progress: 0, message: '', error: null }
const RATIOS: Record<ShapeKey, string> = { '9x16': '9:16', '4x5': '4:5', '1x1': '1:1' }
const STORAGE_KEY = 'project'
const CLEAN = { transcript: false, style: false, crop: false, music: false, watermark: false }
const TAB_KEY = 'clipTab'

/**
 * What can be changed about a clip, in four piles beside the preview. Stacked under each
 * other they made a page six screens long, with the music list alone longer than the window;
 * side by side only the pile you are working on is in the way.
 */
const TABS = [
  { key: 'text', label: 'Ondertitels' },
  { key: 'picture', label: 'Beeld' },
  { key: 'style', label: 'Stijl' },
  { key: 'music', label: 'Muziek' },
] as const
type Tab = (typeof TABS)[number]['key']
const isTab = (value: string | null): value is Tab => TABS.some((t) => t.key === value)

interface Props {
  /** Project to open (for example a clip cut from a full service). */
  projectId: string | null
  onProjectChange: (id: string) => void
  /** Back to the service a clip was cut from, or to the service page for a first one. */
  onToService: (serviceId?: string) => void
}

/** The single-clip editor: upload, transcribe, subtitles, framing, style, preview, render. */
export default function ClipEditor({ projectId, onProjectChange, onToService }: Props) {
  const [project, setProject] = useState<Project | null>(null)
  const [segments, setSegments] = useState<Segment[]>([])
  const [style, setStyle] = useState<Style | null>(null)
  const [crop, setCrop] = useState<CropWindow | null>(null)
  const [music, setMusic] = useState<MusicSettings | null>(null)
  const [watermark, setWatermark] = useState<Watermark | null>(null)
  const [playing, setPlaying] = useState(false)
  const church = useChurch()
  const [renderStatus, setRenderStatus] = useState<RenderStatus>(IDLE)
  const [uploading, setUploading] = useState<number | null>(null)
  const [offline, setOffline] = useState(false)
  const [transcribeStatus, setTranscribeStatus] = useState<RenderStatus>(IDLE)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [currentTime, setCurrentTime] = useState(0)
  const [outputVersion, setOutputVersion] = useState(0)
  const [outroVersion, setOutroVersion] = useState(0)
  // Bumped when subtitles are saved, so the word suggestions look again.
  const [transcriptSavedAt, setTranscriptSavedAt] = useState(0)
  // The clip's own framing: whether it follows the speaker, and whether it is out looking.
  const [searching, setSearching] = useState(false)
  const [searchNote, setSearchNote] = useState('')
  // The window that opens when a video is made: the shapes, and the text to go with it.
  const [delivering, setDelivering] = useState(false)
  const [share, setShare] = useState<ShareSettings | null>(null)
  // Whether a video of this clip exists. A second shape that fails to render does not take
  // away the first, so this is not the same as the last render having gone well.
  const [made, setMade] = useState(false)
  // The colour correction as the preview imitates it, and whether it found anything to do.
  const [picture, setPicture] = useState<string | undefined>(undefined)
  const [corrected, setCorrected] = useState<'measuring' | 'nothing' | 'yes'>('measuring')
  const previewRef = useRef<PreviewHandle>(null)
  const dirty = useRef({ ...CLEAN })
  // Kept for the length of the visit: whoever is fixing the style of one clip usually goes on
  // to fix the next.
  const [tab, setTab] = useState<Tab>(() => {
    const held = heldForNow(TAB_KEY)
    return isTab(held) ? held : 'text'
  })
  const pickTab = (next: Tab) => {
    setTab(next)
    holdForNow(TAB_KEY, next)
  }

  const fail = (e: unknown) => {
    if (e instanceof ApiError && e.offline) {
      setOffline(true)
      return
    }
    setOffline(false)
    setError(e instanceof Error ? e.message : String(e))
  }

  const adopt = useCallback((p: Project) => {
    setProject(p)
    setMade(false)
    setStyle(p.style)
    setCrop(p.crop)
    setMusic(p.music)
    setWatermark(p.watermark)
    setSegments(p.transcriptData?.segments ?? [])
    holdForNow(STORAGE_KEY, p.id)
    onProjectChange(p.id)
  }, [onProjectChange])

  // Open the requested project (or the last one after a page reload).
  useEffect(() => {
    const wanted = projectId ?? heldForNow(STORAGE_KEY)
    if (!wanted || wanted === project?.id) return
    api
      .getProject(wanted)
      .then((p) => {
        adopt(p)
        dirty.current = { ...CLEAN }
        return Promise.all([api.renderStatus(p.id), api.transcribeStatus(p.id)])
      })
      .then(([render, transcribe]) => {
        setRenderStatus(render)
        if (render.status === 'done') setMade(true)
        // A transcription that is still running survives a page reload.
        if (transcribe.status === 'running') setTranscribeStatus(transcribe)
      })
      .catch(() => letGo(STORAGE_KEY))
  }, [projectId, project?.id, adopt])

  // The brand lives in its own menu now; when it is saved the end screen is made again, and
  // the shapes it always wants may have changed.
  const loadShare = useCallback(() => {
    api.share().then(setShare).catch(() => setShare(null))
  }, [])
  useEffect(() => {
    loadShare()
    const again = () => {
      setOutroVersion((v) => v + 1)
      loadShare()
    }
    window.addEventListener('brand-changed', again)
    return () => window.removeEventListener('brand-changed', again)
  }, [loadShare])

  const upload = async (file: File) => {
    setError(null)
    setUploading(0)
    try {
      const p = project?.sourceVideo ? await api.createProject() : project ?? (await api.createProject())
      adopt(await api.upload(p.id, file, setUploading))
      setRenderStatus(IDLE)
      setSegments([])
    } catch (e) {
      fail(e)
    } finally {
      setUploading(null)
    }
  }

  // Debounced auto-save of subtitles, style and framing.
  useEffect(() => {
    if (!project || !dirty.current.transcript) return
    const handle = setTimeout(() => {
      dirty.current.transcript = false
      api.saveTranscript(project.id, { language: 'nl', segments })
        .then(() => setTranscriptSavedAt(Date.now()))
        .catch(fail)
    }, 600)
    return () => clearTimeout(handle)
  }, [segments, project])

  useEffect(() => {
    if (!project || !style || !dirty.current.style) return
    const handle = setTimeout(() => {
      dirty.current.style = false
      api.saveStyle(project.id, style).catch(fail)
    }, 400)
    return () => clearTimeout(handle)
  }, [style, project])

  useEffect(() => {
    if (!project || !crop || !dirty.current.crop) return
    const handle = setTimeout(() => {
      dirty.current.crop = false
      api.saveCrop(project.id, crop).catch(fail)
    }, 400)
    return () => clearTimeout(handle)
  }, [crop, project])

  useEffect(() => {
    if (!project || !music || !dirty.current.music) return
    const handle = setTimeout(() => {
      dirty.current.music = false
      api.saveMusic(project.id, music).catch(fail)
    }, 400)
    return () => clearTimeout(handle)
  }, [music, project])

  useEffect(() => {
    if (!project || !watermark || !dirty.current.watermark) return
    const handle = setTimeout(() => {
      dirty.current.watermark = false
      api.saveWatermark(project.id, watermark).catch(fail)
    }, 400)
    return () => clearTimeout(handle)
  }, [watermark, project])

  const changeWatermark = (next: Watermark) => {
    dirty.current.watermark = true
    setWatermark(next)
  }

  const changeMusic = (next: MusicSettings) => {
    dirty.current.music = true
    setMusic(next)
  }

  const changeCrop = (next: CropWindow) => {
    dirty.current.crop = true
    setCrop(next)
  }

  const follow = (wanted: boolean) => {
    if (!project) return
    setError(null)
    api.setFraming(project.id, wanted).then(setProject).catch(fail)
  }

  /** Look through the clip for the speaker; poll until the job is over. */
  const search = async () => {
    if (!project || searching) return
    setError(null)
    setSearchNote('')
    setSearching(true)
    try {
      await api.track(project.id)
      for (;;) {
        await new Promise((wake) => setTimeout(wake, 1000))
        const state = await api.trackStatus(project.id)
        const share = Math.round((state.job?.progress ?? 0) * 100)
        setSearchNote(state.job?.message ? `${state.job.message} · ${share}%` : '')
        if (!state.job || state.job.status !== 'running') {
          setProject(await api.getProject(project.id))
          if (state.job?.status === 'error' && state.job.error) setError(state.job.error)
          break
        }
      }
    } catch (e) {
      fail(e)
    } finally {
      setSearching(false)
    }
  }
  const [hookBusy, setHookBusy] = useState(false)
  const changeHook = (next: Hook | null) => {
    if (!project) return
    setError(null)
    api.setHook(project.id, next).then(setProject).catch(fail)
  }
  const suggestHook = () => {
    if (!project || hookBusy) return
    setError(null)
    setHookBusy(true)
    // Saved first, so the hook is chosen from the subtitles as they read on screen.
    api.saveTranscript(project.id, { language: 'nl', segments })
      .then(() => api.suggestHook(project.id))
      .then(setProject)
      .catch(fail)
      .finally(() => setHookBusy(false))
  }

  const changeSegments = (next: Segment[]) => {
    dirty.current.transcript = true
    setSegments(next)
  }
  const changeStyle = (next: Style) => {
    dirty.current.style = true
    setStyle(next)
  }

  // Measuring takes a couple of seconds the first time; the answer is remembered after that.
  // A server from before colour correction sends no `enhance`; then it is simply off.
  const enhanceOn = project?.enhance?.on ?? false
  const projectKey = project?.id
  useEffect(() => {
    if (!projectKey || !enhanceOn) {
      setPicture(undefined)
      return
    }
    let alive = true
    setCorrected('measuring')
    api.look(projectKey)
      .then((answer) => {
        if (!alive) return
        setPicture(cssFilter(answer.look))
        setCorrected(answer.look ? 'yes' : 'nothing')
      })
      .catch(() => alive && setCorrected('nothing'))
    return () => {
      alive = false
    }
  }, [projectKey, enhanceOn])

  /** Colour correction on or off, for this clip and every clip not made yet. */
  const changeEnhance = async (on: boolean) => {
    if (!project) return
    setError(null)
    setProject({ ...project, enhance: { on } })
    try {
      setProject(await api.saveEnhance(project.id, on))
    } catch (e) {
      setProject(project)
      fail(e)
    }
  }

  /** Keep the subtitles or the logo to this clip, or go back to the house style. */
  const keepOwn = async (part: LookPart, own: boolean) => {
    if (!project) return
    setError(null)
    // The box ticks at once; the answer from the server follows.
    const before = project.own ?? []
    setProject({ ...project, own: own ? [...before, part] : before.filter((p) => p !== part) })
    try {
      // What was changed a moment ago goes where it was meant to go before the switch flips.
      if (part === 'style' && style && dirty.current.style) await api.saveStyle(project.id, style)
      if (part === 'watermark' && watermark && dirty.current.watermark) await api.saveWatermark(project.id, watermark)
      dirty.current[part] = false
      const next = await api.keepOwn(project.id, part, own)
      setProject(next)
      if (part === 'style') setStyle(next.style)
      else setWatermark(next.watermark)
    } catch (e) {
      setProject(project)
      fail(e)
    }
  }

  const transcribe = async () => {
    if (!project) return
    setError(null)
    try {
      setTranscribeStatus(await api.transcribe(project.id))
    } catch (e) {
      fail(e)
    }
  }

  const stopTranscribe = () => {
    if (!project) return
    api.stopTranscribe(project.id).then(setTranscribeStatus).catch(fail)
  }

  // Follow the transcription and pick up the subtitles once they are written.
  useEffect(() => {
    if (!project || transcribeStatus.status !== 'running') return
    let misses = 0
    const handle = setInterval(async () => {
      try {
        const s = await api.transcribeStatus(project.id)
        misses = 0
        setOffline(false)
        setTranscribeStatus(s)
        if (s.status === 'done') {
          const fresh = await api.getProject(project.id)
          dirty.current.transcript = false
          setSegments(fresh.transcriptData?.segments ?? [])
        }
      } catch (e) {
        misses += 1
        if (misses >= 3) fail(e)
      }
    }, 1000)
    return () => clearInterval(handle)
  }, [project, transcribeStatus.status])

  /** Make the clip in these shapes, or in the ones the church always makes. Throws on failure. */
  const make = useCallback(async (shapes?: ShapeKey[]) => {
    if (!project || !style) return
    // Flush pending edits before rendering.
    await api.saveTranscript(project.id, { language: 'nl', segments })
    await api.saveStyle(project.id, style)
    if (crop) await api.saveCrop(project.id, crop)
    if (music) await api.saveMusic(project.id, music)
    if (watermark) await api.saveWatermark(project.id, watermark)
    dirty.current = { ...CLEAN }
    setRenderStatus(await api.render(project.id, shapes))
  }, [project, style, segments, crop, music, watermark])

  const render = async () => {
    setError(null)
    try {
      await make()
    } catch (e) {
      fail(e)
    }
  }

  // Poll render progress while a job runs. A hiccup in the connection is not an error yet.
  useEffect(() => {
    if (!project || renderStatus.status !== 'running') return
    let misses = 0
    const handle = setInterval(async () => {
      try {
        const s = await api.renderStatus(project.id)
        misses = 0
        setOffline(false)
        setRenderStatus(s)
        if (s.status === 'done') {
          setMade(true)
          setOutputVersion((v) => v + 1)
          // The natural next step after making a video is doing something with it.
          setDelivering(true)
        }
      } catch (e) {
        misses += 1
        if (misses >= 3) fail(e)
      }
    }, 1000)
    return () => clearInterval(handle)
  }, [project, renderStatus.status])

  const stopRender = () => {
    if (!project) return
    api.stopRender(project.id).then(setRenderStatus).catch(fail)
  }

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setDragging(false)
    const file = e.dataTransfer.files[0]
    if (file) void upload(file)
  }

  // A clip either owns a file or points at the recording it was cut from; both count.
  const hasVideo = Boolean(project?.sourceInfo && project.hasFootage)
  const alsoMaking = (share?.shapes ?? []).map((key) => RATIOS[key]).join(' en ')

  return (
    <div>
      {/* With a clip open, its own name stands on the bar below; the explanation is for an
          empty page, which is also where somebody lands who clicked Clip to see what it is. */}
      {!hasVideo && (
        <header className="page-head">
          <h1>Clip</h1>
          <p>
            Hier wordt een fragment een video: ondertitels nakijken, beeld en stijl kiezen, en
            maken. Een fragment dat je in een dienst kiest, komt hier vanzelf terecht.
          </p>
          <p className="aside">
            Nog geen fragment?{' '}
            <button className="link" onClick={() => onToService()}>Kies eerst een dienst</button>.
            Heb je zelf al een kort stuk video, sleep het dan hieronder neer.
          </p>
        </header>
      )}
      {/* A clip cut from a service belongs to it; this is the way back to the other moments. */}
      {hasVideo && project?.origin && (
        <nav className="crumbs" aria-label="Waar je bent">
          <button className="link" onClick={() => onToService(project.origin!.serviceId)}>← Terug naar de dienst</button>
          <span aria-hidden="true">/</span>
          <span className="here">{project.title}</span>
        </nav>
      )}

      {offline && <div className="offline">Geen verbinding met de app. Staat het zwarte venster nog open? Zodra het weer draait gaat dit vanzelf verder.</div>}
      {error && <div className="error">{error}</div>}
      {project && !project.hasFootage && (made ? (
        // The recording went after the video was made, which is what cleaning up is for. The
        // video and the text for under it are still here to take.
        <div className="notice">
          De opname waar dit fragment uit komt is opgeruimd, dus er valt niets meer aan te veranderen.
          De gemaakte video en de tekst erbij staan nog klaar.{' '}
          <button className="small" onClick={() => setDelivering(true)}>Delen en downloaden</button>
        </div>
      ) : (
        <div className="error">
          De opname waar dit fragment uit komt is opgeruimd, dus er valt niets meer te bewerken of te maken.
          Upload de dienst opnieuw als je dit fragment alsnog wilt hebben.
        </div>
      ))}

      <label
        className={`drop ${dragging ? 'active' : ''} ${hasVideo ? 'compact' : ''}`}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <input type="file" accept="video/*,.mp4,.mov,.m4v,.mkv,.webm" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        {uploading !== null ? (
          <span className="uploading">
            <strong>Bezig met uploaden…</strong>
            <span className="bar"><span style={{ display: 'block', height: '100%', width: `${Math.round(uploading * 100)}%`, background: 'var(--purple)' }} /></span>
            <span className="meta">{Math.round(uploading * 100)}%</span>
          </span>
        ) : hasVideo ? (
          <>
            <strong className="drop-title">{project?.title ?? 'Fragment'}</strong>
            <span className="meta">{project?.origin ? 'Geknipt uit de dienst. ' : ''}Sleep hier een ander fragment om opnieuw te beginnen.</span>
          </>
        ) : (
          <>
            <strong>Sleep hier een videofragment, of klik om een bestand te kiezen</strong>
            <span className="hint">Twintig tot negentig seconden werkt het best. Mp4 en mov zijn prima.</span>
          </>
        )}
      </label>

      {!hasVideo && (
        <div className="card start">
          <div className="ghost">9:16</div>
          <div>
            <h2>Van fragment naar reel</h2>
            <ol className="how">
              <li><b>Ondertitels</b> worden automatisch uitgeschreven; jij verbetert wat er misging.</li>
              <li><b>Beeldkader</b> bepaalt welk deel van het brede beeld in de staande video komt.</li>
              <li><b>Stijl</b> regelt lettertype, grootte en kleur van de ondertitels.</li>
              <li><b>Eindscherm</b> van de kerk komt vanzelf achter je clip.</li>
            </ol>
          </div>
        </div>
      )}

      {project && style && crop && music && watermark && hasVideo && (
        <div className="workbench">
          <div className="stage card">
            <VideoPreview
              ref={previewRef}
              sourceUrl={api.sourceUrl(project.id)}
              sourceInfo={project.sourceInfo!}
              outroUrl={api.outroUrl(outroVersion)}
              church={church}
              segments={segments}
              style={style}
              output={project.output}
              crop={crop}
              track={project.track}
              following={project.cropStrategy === 'tracked'}
              watermark={watermark}
              sourceStart={project.sourceStart}
              picture={picture}
              onCropChange={changeCrop}
              onTime={setCurrentTime}
              onPlayState={setPlaying}
            />
            <RenderControls
              hasAudio={Boolean(project.sourceInfo?.hasAudio)}
              hasSubtitles={segments.length > 0}
              transcribeStatus={transcribeStatus}
              canRender={hasVideo}
              renderStatus={renderStatus}
              made={made}
              alsoMaking={alsoMaking}
              onTranscribe={transcribe}
              onRender={render}
              onShare={() => setDelivering(true)}
              onStop={stopRender}
              onStopTranscribe={stopTranscribe}
            />
          </div>
          <div className="clip-side">
            <div className="seg tabs clip-tabs" role="tablist" aria-label="Wat je aan de clip verandert">
              {TABS.map((t) => (
                <button
                  key={t.key}
                  role="tab"
                  aria-selected={tab === t.key}
                  className={tab === t.key ? 'on' : ''}
                  onClick={() => pickTab(t.key)}
                >
                  {t.label}
                  {t.key === 'music' && music.file && <span className="count">aan</span>}
                </button>
              ))}
            </div>
            {tab === 'text' && (
            <>
            <SubtitleEditor segments={segments} currentTime={currentTime} onChange={changeSegments} onSeek={(t) => previewRef.current?.seek(t)}>
              <WordSuggestions projectId={project.id} savedAt={transcriptSavedAt} />
            </SubtitleEditor>
            <HookPanel
              hook={project.hook ?? null}
              options={project.hookOptions ?? []}
              segments={segments}
              duration={project.sourceInfo?.duration ?? 0}
              busy={hookBusy}
              onChange={changeHook}
              onSuggest={suggestHook}
              onPlay={(start, end) => previewRef.current?.playHook(start, end)}
            />
            </>
            )}
            {tab === 'picture' && (
            <FramingPanel
              sourceUrl={api.sourceUrl(project.id)}
              sourceInfo={project.sourceInfo!}
              output={project.output}
              crop={crop}
              currentTime={currentTime}
              playing={playing}
              sourceStart={project.sourceStart}
              track={project.track}
              following={project.cropStrategy === 'tracked'}
              searching={searching}
              searchNote={searchNote}
              onChange={changeCrop}
              onFollow={follow}
              onSearch={search}
              enhance={enhanceOn}
              corrected={corrected}
              picture={picture}
              onEnhance={changeEnhance}
            />
            )}
            {tab === 'style' && (
            <>
            <StylePanel style={style} onChange={changeStyle}
                        own={(project.own ?? []).includes('style')} onOwn={(own) => keepOwn('style', own)} />
            <LogoPanel watermark={watermark} onChange={changeWatermark}
                       own={(project.own ?? []).includes('watermark')} onOwn={(own) => keepOwn('watermark', own)} />
            </>
            )}
            {tab === 'music' && <MusicPanel music={music} onChange={changeMusic} />}
          </div>
        </div>
      )}

      {project && delivering && (
        <DeliveryPanel
          project={project}
          renderStatus={renderStatus}
          version={outputVersion}
          onMake={make}
          onClose={() => {
            setDelivering(false)
            loadShare()
          }}
        />
      )}
    </div>
  )
}
