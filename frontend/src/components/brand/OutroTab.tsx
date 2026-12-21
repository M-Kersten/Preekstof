import { useState } from 'react'
import { api, type ChurchInfo, type FontFamily, type LogoFile, type OutroConfig, type OutroLine, type OutroMotion } from '../../api'
import { resolveWeight } from '../../fonts'
import Explain from '../Explain'
import FontPicker from '../FontPicker'
import EndScreen, { type Editing } from './EndScreen'
import { FREE_TEXT, TAGS, TAG_TYPE } from './tags'

const BACKGROUNDS: { value: OutroConfig['background']['type']; label: string }[] = [
  { value: 'gradient', label: 'Kleurverloop' },
  { value: 'solid', label: 'Effen kleur' },
  { value: 'image', label: 'Foto' },
]
const MOTIONS: { value: OutroMotion; label: string }[] = [
  { value: 'none', label: 'Stilstaand' },
  { value: 'in', label: 'Langzaam inzoomen' },
  { value: 'out', label: 'Langzaam uitzoomen' },
  { value: 'up', label: 'Rustig omhoog' },
]
const BOLD = new Set(['semibold', 'bold', 'extrabold'])
const NEW_WORDS = 'Tekst'
const TOKEN = /(\{(?:churchName|serviceTimes|instagram)\})/

interface Props {
  config: OutroConfig
  church: ChurchInfo
  families: FontFamily[]
  logos: LogoFile[]
  outroUrl: string
  active: number | null
  onPickLine: (index: number | null) => void
  onChange: (patch: Partial<OutroConfig>) => void
  onLogosChanged: () => Promise<unknown>
  onError: (e: unknown) => void
  /** To the tab where the church's details are filled in. */
  onToChurch: () => void
}

/**
 * The end screen behind every video, edited on the screen itself. The texts are typed where
 * they stand and dragged to where they should be; the church's details are labels dragged
 * in from beside it. What is left beside the screen is what has no place on it: the font,
 * the background, the logo, and a fold with how it moves.
 *
 * A line used to be a card with eleven controls, a font of its own and capitals among them.
 * Nobody setting up an end screen once needs that, and everybody had to look past it.
 */
export default function OutroTab({
  config, church, families, logos, outroUrl, active, onPickLine, onChange, onLogosChanged, onError, onToChurch,
}: Props) {
  const [editing, setEditing] = useState<Editing | null>(null)
  const background = config.background
  const setBackground = (patch: Partial<OutroConfig['background']>) => onChange({ background: { ...background, ...patch } })
  const editLine = (index: number, patch: Partial<OutroLine>) =>
    onChange({ lines: config.lines.map((l, i) => (i === index ? { ...l, ...patch } : l)) })

  const removeLine = (index: number) => {
    onChange({ lines: config.lines.filter((_, n) => n !== index) })
    onPickLine(null)
    setEditing(null)
  }
  // Capitals are what you type. A line that had them switched on from before gets them
  // written into its words the first time it is typed in, so what you see stays what is
  // there, and nothing is left on that can no longer be switched off.
  const setText = (index: number, text: string) => {
    if (!text.trim()) return removeLine(index)
    if (!config.lines[index].uppercase) return editLine(index, { text })
    editLine(index, { text: text.split(TOKEN).map((p, i) => (i % 2 ? p : p.toUpperCase())).join(''), uppercase: false })
  }

  /** A label or new words, dropped at a height or added under the rest. */
  const addLine = (what: string, y?: number) => {
    const tag = TAGS.find((t) => t.token === what)
    const last = config.lines.reduce<OutroLine | null>((low, l) => (!low || l.y > low.y ? l : low), null)
    const line: OutroLine = {
      text: tag ? tag.token : NEW_WORDS,
      y: y ?? Math.min(1840, (last?.y ?? 820) + 140),
      align: 'center',
      size: tag?.size ?? 56,
      weight: resolveWeight(families, config.font, 'bold'),
      color: '#FFFFFF',
      font: '',
      spacing: 0,
      uppercase: false,
      delay: Math.min(0.6, config.lines.length * 0.12),
    }
    const index = config.lines.length
    onChange({ lines: [...config.lines, line] })
    onPickLine(index)
    // New words are typed straight away, over the word that holds their place.
    setEditing(what === FREE_TEXT ? { index } : null)
  }

  const uploadBackground = async (file: File) => {
    try {
      const { image } = await api.uploadOutroBackground(file)
      setBackground({ type: 'image', image })
    } catch (e) {
      onError(e)
    }
  }

  const uploadLogo = async (file: File) => {
    try {
      const { file: name } = await api.uploadLogo(file)
      await onLogosChanged()
      onChange({ logo: { ...config.logo, file: name } })
    } catch (e) {
      onError(e)
    }
  }

  const line = active !== null ? config.lines[active] : undefined
  const bold = line ? BOLD.has(line.weight) : false
  const missing = TAGS.filter((t) => !t.value(church).trim())

  return (
    <div className="outro-studio">
      <div className="studio-stage">
        <div className="stuck">
          <div className="line-tools" role="toolbar" aria-label="De gekozen tekst">
            {line && active !== null ? (
              <>
                <button className="small" title="Kleiner" aria-label="Kleiner" onClick={() => editLine(active, { size: Math.max(16, line.size - 4) })}>A−</button>
                <span className="size" aria-label="Grootte">{line.size}</span>
                <button className="small" title="Groter" aria-label="Groter" onClick={() => editLine(active, { size: Math.min(160, line.size + 4) })}>A+</button>
                <input type="color" aria-label="Kleur" title="Kleur" value={line.color} onChange={(e) => editLine(active, { color: e.target.value.toUpperCase() })} />
                <button
                  className={`small ${bold ? 'on' : ''}`}
                  aria-pressed={bold}
                  onClick={() => editLine(active, { weight: resolveWeight(families, line.font || config.font, bold ? 'regular' : 'bold') })}
                >
                  Vet
                </button>
                <button className="small bare" onClick={() => removeLine(active)}>Weghalen</button>
              </>
            ) : (
              <span className="meta">Klik op een tekst om hem te veranderen.</span>
            )}
          </div>
          <EndScreen
            config={config}
            church={church}
            active={active}
            editing={editing}
            onPick={onPickLine}
            onEditing={setEditing}
            onMove={editLine}
            onText={setText}
            onDropNew={addLine}
            onLogoMove={(y) => onChange({ logo: { ...config.logo, y } })}
          />
          <p className="hint">Sleep een tekst of het logo om het te verplaatsen. Dubbelklik op een lege plek voor nieuwe tekst.</p>
        </div>
      </div>

      <div className="studio-side">
        <section className="group">
          <h3>Op het scherm zetten</h3>
          <p className="hint">Sleep naar het scherm, of in een tekst die er al staat. Klikken zet het onderaan.</p>
          <div className="tag-tray">
            <Chip what={FREE_TEXT} label="Eigen tekst" value="Typ zelf iets" onAdd={addLine} />
            {TAGS.map((t) => (
              <Chip key={t.token} what={t.token} label={t.label} value={t.value(church).trim()} onAdd={addLine} />
            ))}
          </div>
          <p className="hint">
            Naam, tijden en Instagram komen uit Gegevens en lopen mee als je ze daar verandert.
            {missing.length > 0 && (
              <>
                {' '}Nog leeg: {missing.map((t) => t.label.toLowerCase()).join(' en ')}.{' '}
                <button className="link" onClick={onToChurch}>Vul in bij Gegevens</button>
              </>
            )}
          </p>
        </section>

        <section className="group">
          <h3>Lettertype</h3>
          {/* One font for the whole screen. A line that had a font of its own from before
              follows along, now that there is nowhere left to change it. */}
          <FontPicker
            id="ofont"
            families={families}
            value={config.font}
            onChange={(font) =>
              onChange({ font, lines: config.lines.map((l) => ({ ...l, font: '', weight: resolveWeight(families, font, l.weight) })) })}
          />
        </section>

        <section className="group">
          <h3>Achtergrond</h3>
          <div className="seg">
            {BACKGROUNDS.map((b) => (
              <button key={b.value} className={background.type === b.value ? 'on' : ''} onClick={() => setBackground({ type: b.value })}>
                {b.label}
              </button>
            ))}
          </div>
          <div className="bg-bits">
            {background.type === 'solid' && (
              <input type="color" aria-label="Kleur" value={background.color} onChange={(e) => setBackground({ color: e.target.value.toUpperCase() })} />
            )}
            {background.type === 'gradient' && (
              <>
                <span className="swatches">
                  {background.colors.map((c, i) => (
                    <input
                      key={i}
                      type="color"
                      aria-label={`Kleur ${i + 1}`}
                      value={c}
                      onChange={(e) => setBackground({ colors: background.colors.map((old, n) => (n === i ? e.target.value.toUpperCase() : old)) })}
                    />
                  ))}
                  {background.colors.length < 4 && (
                    <button className="small" title="Kleur toevoegen" aria-label="Kleur toevoegen" onClick={() => setBackground({ colors: [...background.colors, '#4B1E78'] })}>+</button>
                  )}
                  {background.colors.length > 2 && (
                    <button className="small" title="Laatste kleur weghalen" aria-label="Laatste kleur weghalen" onClick={() => setBackground({ colors: background.colors.slice(0, -1) })}>−</button>
                  )}
                </span>
                <label className="inline" title="Richting van het verloop">
                  <span className="meta">Richting</span>
                  <input type="range" min={0} max={360} step={5} value={background.angle} onChange={(e) => setBackground({ angle: Number(e.target.value) })} />
                </label>
              </>
            )}
            {background.type === 'image' && (
              <>
                <label className="upload-link">
                  {background.image ? 'Andere foto' : 'Foto kiezen'}
                  <input type="file" accept="image/*" onChange={(e) => e.target.files?.[0] && uploadBackground(e.target.files[0])} />
                </label>
                <label className="inline" title="Een donkere laag houdt de tekst leesbaar">
                  <span className="meta">Donkerder</span>
                  <input type="range" min={0} max={0.8} step={0.05} value={background.darken} onChange={(e) => setBackground({ darken: Number(e.target.value) })} />
                </label>
              </>
            )}
          </div>
        </section>

        <section className="group">
          <h3>Logo</h3>
          <div className="logos">
            <button type="button" className={`plain ${config.logo.file ? '' : 'on'}`} onClick={() => onChange({ logo: { ...config.logo, file: '' } })}>geen</button>
            {logos.map((f) => (
              <button
                type="button"
                key={f.file}
                title={f.file}
                className={config.logo.file === f.file ? 'on' : ''}
                onClick={() => onChange({ logo: { ...config.logo, file: f.file } })}
              >
                <img src={api.logoUrl(f.file)} alt={f.file} />
              </button>
            ))}
            <label className="upload-link">
              + Logo
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                onChange={(e) => e.target.files?.[0] && uploadLogo(e.target.files[0])}
              />
            </label>
          </div>
          {config.logo.file && (
            <label className="inline">
              <span className="meta">Grootte</span>
              <input type="range" min={120} max={900} step={20} value={config.logo.width} onChange={(e) => onChange({ logo: { ...config.logo, width: Number(e.target.value) } })} />
            </label>
          )}
        </section>

        <details className="group more-outro">
          <summary>Beweging, duur en de gemaakte video</summary>
          <div className="fields">
            <label htmlFor="motion">Achtergrond</label>
            <select id="motion" value={config.motion} onChange={(e) => onChange({ motion: e.target.value as OutroMotion })}>
              {MOTIONS.map((m) => (
                <option key={m.value} value={m.value}>{m.label}</option>
              ))}
            </select>
            <label htmlFor="dur">Duur</label>
            <div className="inline">
              <input id="dur" type="range" min={2} max={12} step={0.5} value={config.duration} onChange={(e) => onChange({ duration: Number(e.target.value) })} />
              <output>{String(config.duration).replace('.', ',')} s</output>
            </div>
          </div>
          <div className="made">
            <video src={outroUrl} muted playsInline controls preload="metadata"
                   onLoadedMetadata={(e) => (e.currentTarget.currentTime = e.currentTarget.duration / 2)} />
            <div>
              <p className="hint">Zo staat hij nu in de video. Wordt opnieuw gemaakt zodra je opslaat.</p>
              <div className="hint own-film">
                <Explain label="Eigen filmpje gebruiken?">
                  Zet het als outro.mp4 in de map templates en zet generate op false in
                  templates/outro.json. Wie de app beheert weet waar die map staat.
                </Explain>
              </div>
            </div>
          </div>
        </details>
      </div>
    </div>
  )
}

/** A label to drag onto the end screen: a church detail with its value, or new words. */
function Chip({ what, label, value, onAdd }: { what: string; label: string; value: string; onAdd: (what: string) => void }) {
  return (
    <button
      type="button"
      className={`tag-chip ${what === FREE_TEXT ? 'free' : ''}`}
      draggable
      title="Sleep naar het eindscherm, of klik om toe te voegen"
      onDragStart={(e) => {
        e.dataTransfer.setData(TAG_TYPE, what)
        e.dataTransfer.effectAllowed = 'copy'
      }}
      onClick={() => onAdd(what)}
    >
      <strong>{label}</strong>
      <span className={value ? 'value' : 'value empty'}>{value || 'nog leeg'}</span>
    </button>
  )
}
