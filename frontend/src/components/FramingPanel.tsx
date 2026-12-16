import { useEffect, useRef } from 'react'
import type { CropWindow, Output, Track, VideoInfo } from '../api'
import { MAX_ZOOM, canPan, clampCrop, cropGeometry, defaultCrop, minZoom } from '../crop'

/** Past this enlargement the picture goes soft. Just above the 2.7 that caps the automatic zoom in tracking.py, so a plain 9:16 cut from 720p does not warn. */
const SOFT = 2.75
import { cropAt } from '../track'
import Explain from './Explain'
import Section from './Section'

interface Props {
  sourceUrl: string
  sourceInfo: VideoInfo
  output: Output
  crop: CropWindow
  currentTime: number
  playing: boolean
  /** Seconds into the source file where this clip begins. */
  sourceStart?: number
  /** The path found for this clip, if one was found at all. */
  track: Track | null
  following: boolean
  /** True while the app is out looking for the speaker, and how far it has got. */
  searching: boolean
  searchNote: string
  onChange: (crop: CropWindow) => void
  onFollow: (follow: boolean) => void
  onSearch: () => void
  /** Colour correction: on or off, and whether it found anything to correct. */
  enhance: boolean
  corrected: 'measuring' | 'nothing' | 'yes'
  picture?: string
  onEnhance: (on: boolean) => void
}

/**
 * Shows the whole source with the 9:16 output frame drawn on top. Drag the frame to move
 * the crop window, use the slider to zoom; the same numbers drive the preview and the render.
 */
export default function FramingPanel({
  sourceUrl, sourceInfo, output, crop, currentTime, playing, sourceStart = 0,
  track, following, searching, searchNote, onChange, onFollow, onSearch,
  enhance, corrected, picture, onEnhance,
}: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; crop: CropWindow } | null>(null)

  // Keep the thumbnail roughly in step with the preview: follow play/pause, re-sync after seeks.
  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    const wanted = sourceStart + currentTime
    if (Math.abs(v.currentTime - wanted) > 0.75) v.currentTime = wanted
    if (playing && v.paused) void v.play().catch(() => undefined)
    if (!playing && !v.paused) v.pause()
  }, [currentTime, playing, sourceStart])

  // While following, the box sits where the path says at this moment; the user's own
  // window is still what the height and the zoom come from, and what it falls back to.
  const shown = cropAt(crop, track, following, currentTime)
  const g = cropGeometry(sourceInfo, output, shown)
  // Sideways belongs to the path while the frame is following; up and down never does.
  const pan = canPan(sourceInfo, output, crop)
  const movable = { x: pan.x && !following, y: pan.y }
  const low = minZoom(sourceInfo, output)
  // How many pixels of the clip one pixel of the recording becomes. backend/renderer.py
  // stretches and sharpens with care, but past SOFT a face visibly goes soft.
  const enlarged = g.scaledW / sourceInfo.width
  const soft = enlarged > SOFT
  // Frame rectangle in fractions of the source; the frame can be larger than the source (letterbox).
  const frame = {
    left: (g.left - (output.width - g.cropW) / 2) / g.scaledW,
    top: (g.top - (output.height - g.cropH) / 2) / g.scaledH,
    width: output.width / g.scaledW,
    height: output.height / g.scaledH,
  }

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!movable.x && !movable.y) return
    drag.current = { x: e.clientX, y: e.clientY, crop }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    const box = boxRef.current
    if (!d || !box) return
    onChange(clampCrop({
      x: movable.x ? d.crop.x + (e.clientX - d.x) / box.clientWidth : d.crop.x,
      y: movable.y ? d.crop.y + (e.clientY - d.y) / box.clientHeight : d.crop.y,
      zoom: d.crop.zoom,
    }, sourceInfo, output))
  }
  const onPointerUp = () => (drag.current = null)

  const setZoom = (zoom: number) => onChange(clampCrop({ ...crop, zoom }, sourceInfo, output))
  // Following, "back to the start" means what the search proposed, not the app's own default:
  // the speaker was small in the picture and it cropped in for a reason.
  const start = following && track && track.zoom
    ? clampCrop({ x: crop.x, y: track.y ?? 0.5, zoom: track.zoom }, sourceInfo, output)
    : defaultCrop(sourceInfo, output)
  const isDefault = JSON.stringify(crop) === JSON.stringify(start)

  const found = track ? Math.round(track.coverage * 100) : 0
  const canFollow = Boolean(track && track.x.length)

  return (
    <Section
      title="Beeldkader"
      intro="Laat het kader de spreker volgen, of zet het zelf op de goede plek."
    >
      <div className="seg framing-pick">
        <button className={following ? '' : 'on'} onClick={() => onFollow(false)} disabled={searching}>
          Zelf kaderen
        </button>
        <button
          className={following ? 'on' : ''}
          onClick={() => onFollow(true)}
          disabled={searching || !canFollow}
          title={canFollow ? undefined : 'Er is voor deze clip geen spreker gevonden om te volgen'}
        >
          Volg de spreker
        </button>
      </div>

      <p className="hint framing-said">
        {searching
          ? searchNote || 'De clip wordt doorgekeken op de spreker. Dit duurt ongeveer tien seconden per minuut video.'
          : following
            ? `Het kader volgt de spreker${track && track.cuts.length ? `, en springt mee met de ${track.cuts.length} camerawissel${track.cuts.length === 1 ? '' : 's'}` : ''}.${track?.zoom ? ' De spreker stond klein in beeld, dus er is een stuk ingezoomd.' : ''} Klopt het niet, zet het dan zelf.`
            : canFollow
              ? `De spreker is in ${found}% van deze clip gevonden. Sleep het gouden kader, of laat het de spreker volgen.`
              : 'Sleep het gouden kader tot de spreker er goed in staat; slepen in de voorvertoning links werkt ook.'}
        {!searching && !canFollow && (
          <> <button className="bare small" onClick={onSearch}>Zoek de spreker</button></>
        )}
        {!searching && canFollow && !following && track && !track.enough && (
          <> <span className="warn-inline">Er is te weinig teruggevonden om erop te vertrouwen.</span></>
        )}
        {!searching && canFollow && following && (
          <> <button className="bare small" onClick={onSearch}>Opnieuw zoeken</button></>
        )}
      </p>

      <div className="frame-stage">
        <div
          ref={boxRef}
          className="frame-source"
          style={{ aspectRatio: `${sourceInfo.width} / ${sourceInfo.height}` }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          <video ref={videoRef} src={sourceUrl} muted playsInline preload="auto" draggable={false}
                 style={{ filter: picture }} />
          <div
            className={following ? 'frame-box auto' : 'frame-box'}
            style={{
              left: `${frame.left * 100}%`,
              top: `${frame.top * 100}%`,
              width: `${frame.width * 100}%`,
              height: `${frame.height * 100}%`,
              cursor: movable.x || movable.y ? 'grab' : 'default',
            }}
          >
            <span>{following ? 'volgt' : '9:16'}</span>
          </div>
        </div>
      </div>
      <div className="fields" style={{ marginTop: '1rem' }}>
        <label htmlFor="zoom">Zoom</label>
        <div className="inline">
          <input id="zoom" type="range" min={low} max={MAX_ZOOM} step={0.01} value={crop.zoom} onChange={(e) => setZoom(Number(e.target.value))} />
          <output>{crop.zoom.toFixed(2)}×</output>
        </div>
        <label>Positie</label>
        <div className="inline">
          <span className="meta">
            {Math.round((following ? shown.x : crop.x) * 100)}% van links · {Math.round(crop.y * 100)}% van boven
          </span>
          <button className="small" onClick={() => onChange(start)} disabled={isDefault}>Herstel</button>
          <button className="small" onClick={() => setZoom(low)} title="Laat het hele beeld zien, met zwarte balken">Hele beeld</button>
          <button className="small" onClick={() => setZoom(1)} title="Vul de staande video helemaal">Beeldvullend</button>
        </div>
      </div>
      {enlarged >= 1.5 && (
        <p className={`hint enlarged ${soft ? 'soft' : ''}`}>
          De opname is {sourceInfo.width}×{sourceInfo.height}. In de clip wordt elke pixel daarvan{' '}
          {enlarged.toFixed(1).replace('.', ',')} pixels
          {soft
            ? '. Zo ver vergroot wordt het beeld zichtbaar zacht. Zoom minder ver in, of gebruik een opname met een hogere resolutie.'
            : '.'}
        </p>
      )}
      <div className="hint">
        <span className="says">
          Het donkere deel valt weg.
          {following && ' Links en rechts gaat op de spreker; omhoog en omlaag sleep je zelf.'}
        </span>
        <Explain>
          Met de zoom-schuif snijd je verder in, of laat je het hele beeld zien met zwarte balken.
          Herstel zet het kader terug in het midden.
        </Explain>
      </div>
      <div className="enhance-row">
        <label className="check">
          <input type="checkbox" checked={enhance} onChange={(e) => onEnhance(e.target.checked)} />
          <span>Kleur en contrast verbeteren</span>
        </label>
        <p className="hint">
          {!enhance
            ? 'Staat uit. '
            : corrected === 'measuring'
              ? 'Het beeld wordt gemeten. '
              : corrected === 'nothing'
                ? 'Deze opname gebruikt het hele bereik al, dus er verandert niets. '
                : 'Een vlak, grijzig beeld wordt weer echt zwart en wit, met iets meer kleur. '}
          Geldt voor elke clip die nog niet gemaakt is.
        </p>
      </div>
    </Section>
  )
}
