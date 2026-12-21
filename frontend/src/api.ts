import type { Look } from './look'

export type FontWeight = 'regular' | 'medium' | 'semibold' | 'bold' | 'extrabold'

export type SubtitleAnimation = 'none' | 'fade' | 'pop' | 'slide'

export interface Style {
  font: string
  fontSize: number
  fontWeight: FontWeight
  color: string
  outline: number
  outlineColor: string
  background: boolean
  animation: SubtitleAnimation
  /** How long the animation runs, in milliseconds. */
  animationSpeed: number
  /** Light up each word as it is said. */
  highlight: boolean
  highlightColor: string
}

export type Corner = 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight'

/** A logo in a corner of the clip. Files live in templates/logos. */
export interface Watermark {
  file: string
  corner: Corner
  /** Share of the video width, 0.04 to 0.5. */
  width: number
  opacity: number
  margin: number
}

export interface Output {
  width: number
  height: number
  fps: number
}

/** One word and when it was said, for lighting it up as it is spoken. */
export interface Spoken {
  start: number
  end: number
  word: string
}

export interface Segment {
  start: number
  end: number
  text: string
  /** Whisper's own timings. They stop matching the text the moment somebody edits it, so
   *  read them through wordTimes() rather than trusting them. */
  words?: Spoken[]
}

export interface Transcript {
  language: string
  segments: Segment[]
}

export interface VideoInfo {
  width: number
  height: number
  duration: number
  fps: number
  videoCodec: string | null
  hasAudio: boolean
  audioCodec: string | null
  audioSampleRate: number | null
  audioChannels: number | null
}

export interface ClipOrigin {
  serviceId: string
  candidateId: string | null
  start: number
  end: number
}

export interface CropWindow {
  /** Centre of the 9:16 frame as a fraction of the scaled source (0.5 = centred). */
  x: number
  y: number
  /** 1 fills the frame, smaller letterboxes, larger crops in further. */
  zoom: number
}

/** The path the crop walks when it follows the speaker. Read with src/track.ts. */
export interface Track {
  /** Samples per second, evenly spaced from the start of the clip. */
  fps: number
  /** Centre of the frame, as a fraction of the scaled source. Same units as CropWindow.x. */
  x: number[]
  /** How much of the clip the speaker was actually found in, 0 to 1. */
  coverage: number
  /** "face" or "person": what it mostly had to go on. */
  subject: string
  /** How far to crop in when the speaker was small in the picture; null = as it was. */
  zoom: number | null
  /** Where to put the frame vertically once it is cropped in; null = as it was. */
  y: number | null
  /** Seconds where the camera changed. */
  cuts: number[]
  /** Samples the frame jumped to; nothing may interpolate across one. */
  jumps: number[]
  /** False: too little was found for this to be worth offering. */
  enough: boolean
}

export type LookPart = 'style' | 'watermark'

/** Colour and contrast lifted where the recording is flat (backend/look.py). */
export interface Enhance {
  on: boolean
}

/** A few seconds from later in the clip, played before it starts (backend/hooks.py). */
export interface Hook {
  /** Seconds into the clip, like the subtitles. */
  start: number
  end: number
  text: string
  on: boolean
  by: 'claude' | 'hand'
}

export interface Project {
  id: string
  createdAt: string
  title: string | null
  origin: ClipOrigin | null
  sourceVideo: string | null
  sourceInfo: VideoInfo | null
  transcript: string | null
  style: Style
  output: Output
  outro: string
  music: MusicSettings
  watermark: Watermark
  cropStrategy: 'static' | 'tracked'
  crop: CropWindow
  track: Track | null
  /** Absent from a server older than hooks. */
  hook?: Hook | null
  /** What was proposed, so another can be taken without asking again. */
  hookOptions?: Hook[]
  /** What this clip keeps to itself instead of sharing the house style. */
  own: LookPart[]
  enhance: Enhance
  transcriptData: Transcript | null
  /** Seconds into the source file where this clip begins; 0 when the clip owns its file. */
  sourceStart: number
  /** False when the recording this clip was cut from has been cleaned up. */
  hasFootage: boolean
}

export interface RenderStatus {
  status: 'idle' | 'running' | 'done' | 'error' | 'cancelled'
  progress: number
  message: string
  error: string | null
  canStop?: boolean
}

/** The shapes a clip can be made in. Upright is always made; the others on request. */
export type ShapeKey = '9x16' | '4x5' | '1x1'
export const MAIN_SHAPE: ShapeKey = '9x16'

/** One shape of one clip, and where the clip stands with it. */
export interface ShapeState {
  key: ShapeKey
  /** How a person writes it: "4:5". */
  ratio: string
  name: string
  /** Where it goes, in the words of somebody posting it. */
  use: string
  width: number
  height: number
  ready: boolean
  /** Made before the last change to the clip, so it shows the version from before. */
  stale: boolean
  madeAt: string | null
  mb: number | null
  /** Made every time "Video maken" is pressed. */
  always: boolean
}

/** How this church puts its clips out. Set once, used for every clip. */
export interface ShareSettings {
  /** Shapes made every time next to the upright one. */
  shapes: ShapeKey[]
  address: 'je' | 'u'
  hashtags: string[]
  /** Where the whole service can be watched; empty uses the page it came from. */
  link: string
  /** Open the Instagram and Facebook text with one word in capitals: "GENADE · ...". */
  heading: boolean
}

export interface Delivery {
  shapes: ShapeState[]
  /** False when the recording is gone and nothing new can be made from it. */
  canMake: boolean
  share: ShareSettings
}

/** A moment of the clip that would make a good cover. */
export interface CoverOption {
  /** Seconds into the clip. */
  at: number
  /** How it stands next to the best moment of this clip, 0 to 1. */
  score: number
  /** Whether a face was found in the frame at that moment. */
  face: boolean
}

export interface CoverChosen {
  at: number
  madeAt: string | null
  /** Made before the frame, the logo or the colour of the clip changed. */
  stale: boolean
  shapes: { key: ShapeKey; ratio: string; name: string; width: number; height: number }[]
}

export interface CoverState {
  options: CoverOption[]
  chosen: CoverChosen | null
  /** False when the recording is gone and no still can be cut from it. */
  canMake: boolean
  /** Seconds the clip lasts. */
  duration: number
  /** The search for moments, while it runs or after it failed. */
  job: RenderStatus | null
}

export type Platform = 'instagram' | 'facebook' | 'youtube' | 'whatsapp'

/** What can be changed by hand: a text, or the title YouTube asks for. */
export type PostPart = Platform | 'title'

/** The texts to put under the clip, one per place, ready to paste. */
export interface PostView {
  texts: Record<Platform, string>
  /** The title for YouTube, which asks for one before anything else. */
  title: string
  /** The texts, and the title, that were changed by hand. */
  own: PostPart[]
  /** The passage the clip names, checked against what was said. */
  bible: string
  by: 'model' | 'template'
  /** Why the plain version is showing, when it is. */
  note: string
  written: string
  link: string
  /** Where the link came from: typed in, this service's own page, or the church's page. */
  linkFrom: '' | 'merk' | 'dienst' | 'station'
}

export interface PostState {
  job: RenderStatus
  post: PostView | null
}

/** One recording or clip that could be cleaned up, and what that would give back. */
export interface StorageItem {
  kind: 'service' | 'project'
  id: string
  title: string
  createdAt: string
  days: number
  mb: number
  /** What survives the cleanup, in the user's words. */
  keeps: string
  /** Empty when it can go; otherwise why it cannot yet. */
  blocked: string
  /** For a clip: the title of the service it was cut from. */
  source?: string
}

export interface StorageReport {
  keepWeeks: number
  freeGb: number
  lowDisk: boolean
  usedMb: number
  oldMb: number
  items: StorageItem[]
}

/** A newer version, and how far this install has got with it (backend/updates.py). */
export interface UpdateState {
  running: string
  latest: { version: string; headline: string; url: string } | null
  newer: boolean
  /** Why the button cannot do it here; then the link is the way. Empty when it can. */
  why: string
  /** The version that is ready to go in at the next start. */
  staged: string | null
  /** False when the app runs without the launcher, and nobody would start it again. */
  canRestart: boolean
  job: RenderStatus | null
}

export interface HealthCheck {
  name: string
  ok: boolean
  detail: string
}

export interface Health {
  ok: boolean
  /** Which version is running, so a support call can start with an answer. */
  version: string
  /** Fingerprint of the server code the running process started with. */
  build?: string
  checks: HealthCheck[]
}

/** One step of the proof: whether it ran, what it found, and how long it took. */
export interface SelfTestStep {
  step: string
  name: string
  ok: boolean
  detail: string
  seconds: number
  skipped: boolean
}

export interface SelfTestResult {
  ok: boolean
  /** What the speech model read back out of the spoken sentence. */
  heard: string
  steps: SelfTestStep[]
  at: string
}

export interface SelfTest {
  last: SelfTestResult | null
  hasClip: boolean
  job: RenderStatus | null
}

/** What the welcome still has to ask a church, and what it can already fill in. */
export interface SetupState {
  done: boolean
  version: string
  provider: string
  /** There is something to talk to; always so with a model on this computer. */
  hasKey: boolean
  /** A key of Claude is on this computer, whoever does the reading now. */
  claudeKey: boolean
  /** A model for this computer is being fetched and will take over once it has answered. */
  preparing: boolean
  churchName: string
  station: string
  skippedStation: boolean
  missing: ('key' | 'church' | 'station')[]
}

/** A model on this computer: can it, what is here already, and how far is the rest. */
export interface LocalState {
  level: 'good' | 'slow' | 'no'
  /** What this computer can do, in a sentence. */
  says: string
  /** Ollama itself. "away" is one on another computer that does not answer. */
  program: 'running' | 'stopped' | 'missing' | 'away'
  model: string
  modelGb: string
  present: boolean
  /** False on Linux, where installing takes root and is left to the owner. */
  canInstall: boolean
  command: string
  link: string
  /** Disk space for what is still missing; empty when nothing is. */
  needs: string
  free: string
  using: boolean
  job: RenderStatus | null
}

/** What one analysis run would send to the model, and what it costs. */
export interface AnalysisEstimate {
  provider: string
  model: string
  /** Windows actually sent; the rest of the service is not preaching. */
  windows: number
  skippedMinutes: number
  tokens: number
  costEur: number
}

export interface OutroLine {
  text: string
  y: number
  align: 'left' | 'center' | 'right'
  size: number
  weight: FontWeight
  color: string
  font: string
  spacing: number
  uppercase: boolean
  delay: number
}

export type OutroMotion = 'none' | 'in' | 'out' | 'up'

export interface OutroConfig {
  generate: boolean
  duration: number
  motion: OutroMotion
  font: string
  fade: number
  background: { type: 'solid' | 'gradient' | 'image'; color: string; colors: string[]; angle: number; image: string; darken: number }
  logo: { file: string; width: number; y: number }
  lines: OutroLine[]
}

export interface FontFamily {
  name: string
  /** File-name prefix in /templates/fonts; empty for the system font. */
  stem: string
  weights: FontWeight[]
  /** How tall libass draws a line, against the letter size a browser uses. See fonts.asLibass. */
  box: number
}

export interface MusicSettings {
  file: string
  volume: number
  duck: boolean
  fadeOut: number
}

export interface LogoFile {
  file: string
}

/** A track that can go under a clip: one of the library that ships with the app, or the church's own. */
export interface MusicFile {
  file: string
  title: string
  /** Who made it, as its licence asks for it to be named. */
  credit: string
  /** The line its licence asks for in the post's description; the app adds it to the post texts. */
  attribution?: string
  /** Ships with the app; cannot be thrown away. */
  library: boolean
  sizeMb: number
  /** Where the browser plays it from. */
  url: string
}

/** The words a church uses that a speech model would not guess. */
export interface Vocabulary {
  preachers: string[]
  series: string[]
  songbooks: string[]
  places: string[]
  extra: string[]
  corrections: Record<string, string>
}

export interface Brand {
  id: string
  name: string
  church: ChurchInfo
  outro: OutroConfig
  subtitleStyle: Style
  music: MusicSettings
  watermark: Watermark
  vocabulary: Vocabulary
  share: ShareSettings
}

export interface BrandSummary {
  id: string
  name: string
  active: boolean
}

/** Small payload used while polling a running job; the transcript is left out on purpose. */
export interface ServiceProgress {
  status: Service['status']
  error: string | null
  warning: string | null
  job: RenderStatus | null
  candidates: number
  clips: number
}

export interface ChurchInfo {
  churchName: string
  serviceTimes: string[]
  instagram: string
  /** The number in the address of this church's page on kerkdienstgemist.nl. */
  kerkdienstgemistStation: string
}

/** A service that has been worked on before, to go back to. */
export interface ServiceSummary {
  id: string
  title: string
  status: ServiceStatus
  createdAt: string
  duration: number | null
  hasFootage: boolean
  clips: number
  moments: number
  /** Who preached, as the church wrote it. Empty when nobody filled it in. */
  preacher: string
  /** Where to get the still that came with the recording, or null when there is none. */
  poster: string | null
  /** The page it was fetched from; empty for a file that was dragged in. */
  link?: string
}

/** One service standing on a church's page there. */
export interface StationService {
  id: string
  title: string
  when: string
  url: string
  duration: number | null
  /** Who preached, as the church wrote it. Empty when nobody filled it in. */
  preacher: string
  /** A still, straight off the platform. The link is signed, so it does not keep. */
  poster: string | null
}

export interface StationServices {
  id: string
  name: string
  url: string
  services: StationService[]
  /** Which page of ten this is, newest first, and whether an older one follows. */
  page?: number
  more?: boolean
  /** How many recordings the platform keeps for this church in all. */
  total?: number | null
}

/** An error from the API. `offline` means the app itself could not be reached. */
export class ApiError extends Error {
  offline: boolean
  constructor(message: string, offline = false) {
    super(message)
    this.offline = offline
  }
}

export const OFFLINE_MESSAGE = 'Geen verbinding met de app. Staat het zwarte venster nog open?'
export const OUTDATED_MESSAGE =
  'Dit kent de app nog niet: het zwarte venster draait een oudere versie. Sluit het en start de app opnieuw.'

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(url, init)
  } catch {
    throw new ApiError(OFFLINE_MESSAGE, true)
  }
  if (!res.ok) {
    let detail = res.statusText
    try {
      detail = (await res.json()).detail ?? detail
    } catch {
      /* not JSON */
    }
    if (res.status >= 500 && !detail) detail = 'De app kon dit niet verwerken. Kijk in het zwarte venster voor details.'
    // Every route of ours answers a 404 in Dutch. The bare English one means the route is not
    // there at all: the interface is newer than the server that is running.
    if (res.status === 404 && detail === 'Not Found') detail = OUTDATED_MESSAGE
    throw new ApiError(typeof detail === 'string' ? detail : JSON.stringify(detail))
  }
  return res.json() as Promise<T>
}

/** Upload with a progress callback; fetch cannot report how much has been sent. */
function upload<T>(url: string, file: File, onProgress?: (fraction: number) => void): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const form = new FormData()
    form.append('file', file)
    const xhr = new XMLHttpRequest()
    xhr.open('POST', url)
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total)
    xhr.onload = () => {
      let data: { detail?: string } = {}
      try {
        data = JSON.parse(xhr.responseText)
      } catch {
        reject(new ApiError(`Onverwacht antwoord van de app (${xhr.status}).`))
        return
      }
      if (xhr.status >= 400) reject(new ApiError(data.detail ?? `Uploaden mislukt (${xhr.status}).`))
      else resolve(data as T)
    }
    xhr.onerror = () => reject(new ApiError(OFFLINE_MESSAGE, true))
    xhr.ontimeout = () => reject(new ApiError('Het uploaden duurde te lang.', true))
    xhr.send(form)
  })
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
})

export const api = {
  createProject: () => request<Project>('/projects', { method: 'POST' }),
  getProject: (id: string) => request<Project>(`/projects/${id}`),
  upload: (id: string, file: File, onProgress?: (fraction: number) => void) =>
    upload<Project>(`/projects/${id}/upload`, file, onProgress),
  transcribe: (id: string) => request<RenderStatus>(`/projects/${id}/transcribe`, { method: 'POST' }),
  transcribeStatus: (id: string) => request<RenderStatus>(`/projects/${id}/transcribe-status`),
  stopTranscribe: (id: string) => request<RenderStatus>(`/projects/${id}/transcribe/stop`, { method: 'POST' }),
  saveTranscript: (id: string, transcript: Transcript) =>
    request<Transcript>(`/projects/${id}/transcript`, json('PUT', transcript)),
  saveStyle: (id: string, style: Style) => request<Project>(`/projects/${id}/style`, json('PUT', style)),
  saveCrop: (id: string, crop: CropWindow) => request<Project>(`/projects/${id}/crop`, json('PUT', crop)),
  /** Follow the speaker, or go back to the window set by hand. */
  keepOwn: (id: string, part: LookPart, own: boolean) =>
    request<Project>(`/projects/${id}/own`, json('PUT', { part, own })),
  setFraming: (id: string, follow: boolean) => request<Project>(`/projects/${id}/framing`, json('PUT', { follow })),
  setHook: (id: string, hook: Hook | null) => request<Project>(`/projects/${id}/hook`, json('PUT', { hook })),
  suggestHook: (id: string) => request<Project>(`/projects/${id}/hook/suggest`, { method: 'POST' }),
  /** Look through this clip for the speaker. Runs as a job; watch it with trackStatus. */
  track: (id: string) => request<RenderStatus>(`/projects/${id}/track`, { method: 'POST' }),
  trackStatus: (id: string) =>
    request<{ job: RenderStatus | null; cropStrategy: 'static' | 'tracked'; track: Track | null }>(`/projects/${id}/track`),
  saveMusic: (id: string, music: MusicSettings) => request<Project>(`/projects/${id}/music`, json('PUT', music)),
  saveMeta: (id: string, title: string) => request<Project>(`/projects/${id}/meta`, json('PUT', { title })),
  saveWatermark: (id: string, watermark: Watermark) =>
    request<Project>(`/projects/${id}/watermark`, json('PUT', watermark)),
  saveEnhance: (id: string, on: boolean) => request<Project>(`/projects/${id}/enhance`, json('PUT', { on })),
  look: (id: string) => request<{ on: boolean; look: Look | null }>(`/projects/${id}/look`),
  wordSuggestions: (id: string) =>
    request<{ suggestions: Record<string, string> }>(`/projects/${id}/word-suggestions`),
  learnWords: (id: string, corrections: Record<string, string>) =>
    request<{ learned: number; total: number }>(`/projects/${id}/word-suggestions`, json('POST', { corrections })),
  logos: () => request<LogoFile[]>('/logos'),
  uploadLogo: (file: File, onProgress?: (f: number) => void) => upload<LogoFile>('/logos', file, onProgress),
  deleteLogo: (name: string) => request<LogoFile>(`/logos/${encodeURIComponent(name)}`, { method: 'DELETE' }),
  logoUrl: (name: string) => `/templates/logos/${encodeURIComponent(name)}`,
  music: () => request<MusicFile[]>('/music'),
  uploadMusic: (file: File, onProgress?: (f: number) => void) => upload<{ file: string }>('/music', file, onProgress),
  deleteMusic: (name: string) => request<{ file: string }>(`/music/${encodeURIComponent(name)}`, { method: 'DELETE' }),
  brands: () => request<BrandSummary[]>('/brands'),
  brand: (id: string) => request<Brand>(`/brands/${id}`),
  saveBrand: (brand: Brand) => request<Brand>(`/brands/${brand.id}`, json('PUT', brand)),
  /** The subtitles of the house, and of every clip not made yet that still wore the old ones. */
  saveHouseStyle: (style: Style) => request<Style>('/house/style', json('PUT', style)),
  createBrand: (name: string, copyFrom?: string) => request<Brand>('/brands', json('POST', { name, copyFrom })),
  activateBrand: (id: string) => request<Brand>(`/brands/${id}/activate`, { method: 'POST' }),
  deleteBrand: (id: string) => request<BrandSummary[]>(`/brands/${id}`, { method: 'DELETE' }),
  /** Make the clip. Without shapes: upright, plus whatever the church always wants. */
  render: (id: string, shapes?: ShapeKey[]) =>
    request<RenderStatus>(`/projects/${id}/render`, shapes ? json('POST', { shapes }) : { method: 'POST' }),
  delivery: (id: string) => request<Delivery>(`/projects/${id}/delivery`),
  cover: (id: string) => request<CoverState>(`/projects/${id}/cover`),
  /** Look through the clip for its sharpest moments. Runs beside everything else. */
  findCover: (id: string) => request<CoverState>(`/projects/${id}/cover/find`, { method: 'POST' }),
  /** Make the cover of one moment, in every shape. */
  chooseCover: (id: string, at: number) => request<CoverState>(`/projects/${id}/cover`, json('PUT', { at })),
  post: (id: string) => request<PostState>(`/projects/${id}/post`),
  /** Write the texts again; what was changed by hand in them goes. */
  rewritePost: (id: string) => request<PostState>(`/projects/${id}/post`, { method: 'POST' }),
  editPost: (id: string, platform: PostPart, text: string) =>
    request<PostState>(`/projects/${id}/post`, json('PUT', { platform, text })),
  share: () => request<ShareSettings>('/share'),
  saveShare: (share: ShareSettings) => request<ShareSettings>('/share', json('PUT', share)),
  stopRender: (id: string) => request<RenderStatus>(`/projects/${id}/render/stop`, { method: 'POST' }),
  health: () => request<Health>('/health'),
  update: () => request<UpdateState>('/update'),
  startUpdate: () => request<RenderStatus>('/update', { method: 'POST' }),
  restartForUpdate: () => request<{ restarting: boolean }>('/update/restart', { method: 'POST' }),
  /** Ten seconds through the whole chain, so nobody finds out on a Sunday. */
  selfTest: () => request<SelfTest>('/selftest'),
  runSelfTest: () => request<RenderStatus>('/selftest', { method: 'POST' }),
  storage: () => request<StorageReport>('/storage'),
  cleanOne: (kind: StorageItem['kind'], id: string) =>
    request<StorageReport>('/storage/clean', json('POST', { kind, id })),
  cleanOld: () => request<StorageReport>('/storage/clean-old', { method: 'POST' }),
  renderStatus: (id: string) => request<RenderStatus>(`/projects/${id}/render-status`),
  church: () => request<ChurchInfo>('/church'),
  /** The mishearings this church knows about, for flagging one still in a line. */
  words: () => request<{ corrections: Record<string, string> }>('/words'),
  fonts: () => request<FontFamily[]>('/fonts'),
  outroConfig: () => request<OutroConfig>('/outro'),
  saveOutro: (config: OutroConfig) => request<OutroConfig>('/outro', json('PUT', config)),
  uploadOutroBackground: (file: File) => upload<{ image: string }>('/outro/background', file),
  rebuildOutro: () => request<OutroConfig>('/outro/rebuild', { method: 'POST' }),
  sourceUrl: (id: string) => `/projects/${id}/source`,
  outputUrl: (id: string, shape: ShapeKey = MAIN_SHAPE) =>
    shape === MAIN_SHAPE ? `/projects/${id}/output` : `/projects/${id}/output?shape=${shape}`,
  coverOptionUrl: (id: string, n: number, at: number) => `/projects/${id}/cover/option/${n}?at=${at}`,
  coverLookUrl: (id: string, at: number) => `/projects/${id}/cover/look?at=${at.toFixed(3)}`,
  coverFileUrl: (id: string, shape: ShapeKey, stamp: string) =>
    `/projects/${id}/cover/file?shape=${shape}&v=${encodeURIComponent(stamp)}`,
  outroUrl: (version = 0) => `/templates/outro.mp4?v=${version}`,
}

// --- full-service clip discovery ---------------------------------------------

export type ServiceStatus =
  | 'created' | 'fetching' | 'uploaded' | 'transcribing' | 'transcribed' | 'analyzing' | 'ready' | 'processing' | 'complete' | 'error'

export interface TimeRange {
  start: number
  end: number
}

export type CandidateSource = 'found' | 'self'

export interface ClipCandidate {
  id: string
  start: number
  end: number
  title: string
  summary: string
  reason: string
  confidence: number
  selected: boolean
  score: number
  alternateBoundaries: TimeRange[]
  /** False when the second pass judged another moment better. Still available. */
  shortlisted: boolean
  /** One line: why it was picked, or why it was passed over. */
  verdict: string
  /** Which part of the service it comes from. */
  part: string
  /** "self": cut out of the transcript by hand, which the search may never touch. */
  source: CandidateSource
}

/** One stretch of the service: welcome, songs, reading, prayer, sermon, notices, blessing. */
export interface ServiceBlock {
  part: string
  label: string
  start: number
  end: number
  confidence: number
}

export interface ProcessedClip {
  candidateId: string
  projectId: string
  title: string
  start: number
  end: number
  createdAt: string
}

export interface Service {
  id: string
  createdAt: string
  title: string
  sourceVideo: string | null
  sourceInfo: VideoInfo | null
  transcript: string | null
  status: ServiceStatus
  error: string | null
  warning: string | null
  /** Use the slower model that hears more. Applies to the next run. */
  accurate: boolean
  /** What somebody said this recording is: only the sermon, a whole service, or nothing yet. */
  sermonOnly: boolean | null
  /** How it is read right now: what was said, and otherwise what its length suggests. */
  sermonAlone: boolean
  /** The part of the recording the next run writes out; null is all of it. */
  part: TimeRange | null
  /** The part the text that is there covers; null is all of it. */
  heard: TimeRange | null
  /** What the preaching is about, when the church knows beforehand. */
  sermonTitle: string
  series: string
  /** Who preached, as the church wrote it on its own page. */
  preacher: string
  /** Where to get the still that came with this recording, or null when there is none. */
  posterUrl: string | null
  shape: ServiceBlock[]
  candidates: ClipCandidate[]
  clips: ProcessedClip[]
  transcriptData: Transcript | null
  analysis: AnalysisEstimate | null
  job: RenderStatus | null
}

export const setupApi = {
  read: () => request<SetupState>('/setup'),
  /** Tried against the API before it is written down, so a typo says so here. */
  saveKey: (key: string) => request<SetupState & { model: string }>('/setup/key', json('PUT', { key })),
  dropKey: () => request<SetupState>('/setup/key', { method: 'DELETE' }),
  local: () => request<LocalState>('/local'),
  /** Fetches whatever is missing, tries the model once, and then lets it do the reading. */
  prepareLocal: () => request<RenderStatus>('/local', { method: 'POST' }),
  stopLocal: () => request<RenderStatus>('/local', { method: 'DELETE' }),
  backToClaude: () => request<SetupState>('/setup/reader', json('PUT', { provider: 'anthropic' })),
  saveChurch: (patch: {
    churchName?: string
    station?: string
    serviceTimes?: string[]
    instagram?: string
  }) => request<SetupState>('/setup/church', json('PUT', patch)),
  done: (skippedStation: boolean) => request<SetupState>('/setup/done', json('POST', { skippedStation })),
  reopen: () => request<SetupState>('/setup/reopen', { method: 'POST' }),
}

export const serviceApi = {
  create: () => request<Service>('/services', { method: 'POST' }),
  /** The services worked on before, newest first, so closing one is not losing it. */
  recent: () => request<ServiceSummary[]>('/services'),
  get: (id: string) => request<Service>(`/services/${id}`),
  status: (id: string) => request<ServiceProgress>(`/services/${id}/status`),
  upload: (id: string, file: File, onProgress?: (fraction: number) => void) =>
    upload<Service>(`/services/${id}/upload`, file, onProgress),
  /** Fetch the recording from where the church already publishes it. */
  link: (id: string, url: string) => request<Service>(`/services/${id}/link`, json('POST', { url })),
  /** The services standing on this church's own page at kerkdienstgemist. */
  station: (station: string, page = 1) =>
    request<StationServices>(`/kerkdienstgemist/stations/${encodeURIComponent(station)}${page > 1 ? `?page=${page}` : ''}`),
  transcribe: (id: string) => request<Service>(`/services/${id}/transcribe`, { method: 'POST' }),
  setAccuracy: (id: string, accurate: boolean) =>
    request<Service>(`/services/${id}/accuracy`, json('PUT', { accurate })),
  setAbout: (id: string, sermonTitle: string, series: string) =>
    request<Service>(`/services/${id}/about`, json('PUT', { sermonTitle, series })),
  /** Who preached, for a church that does not fill it in on its own page. */
  setPreacher: (id: string, preacher: string) =>
    request<Service>(`/services/${id}/about`, json('PUT', { preacher })),
  /** Only the sermon, or a whole service with singing and notices around it. */
  setSermonOnly: (id: string, sermonOnly: boolean) =>
    request<Service>(`/services/${id}/sermon-only`, json('PUT', { sermonOnly })),
  /** Where the sermon sits, so only that is written out. Null is the whole recording. */
  setPart: (id: string, part: TimeRange | null) =>
    request<Service>(`/services/${id}/part`, json('PUT', { part })),
  analyze: (id: string) => request<Service>(`/services/${id}/analyze`, { method: 'POST' }),
  saveCandidates: (id: string, candidates: ClipCandidate[]) =>
    request<ClipCandidate[]>(`/services/${id}/candidates`, json('PUT', candidates)),
  processSelected: (id: string) => request<Service>(`/services/${id}/process-selected`, { method: 'POST' }),
  stop: (id: string) => request<Service>(`/services/${id}/stop`, { method: 'POST' }),
  removeClip: (id: string, projectId: string) =>
    request<Service>(`/services/${id}/clips/${projectId}`, { method: 'DELETE' }),
  sourceUrl: (id: string) => `/services/${id}/source`,
}
