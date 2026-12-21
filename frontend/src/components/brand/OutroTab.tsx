import { api, type ChurchInfo, type FontFamily, type FontWeight, type LogoFile, type OutroConfig, type OutroLine, type OutroMotion } from '../../api'
import { WEIGHT_LABELS, resolveWeight, weightsOf } from '../../fonts'
import Explain from '../Explain'
import FontPicker from '../FontPicker'
import EndScreen from './EndScreen'

const BACKGROUNDS: { value: OutroConfig['background']['type']; label: string }[] = [
  { value: 'gradient', label: 'Kleurverloop' },
  { value: 'solid', label: 'Effen kleur' },
  { value: 'image', label: 'Foto' },
]
const ALIGNMENTS: { value: OutroLine['align']; label: string; title: string }[] = [
  { value: 'left', label: '◧', title: 'Links uitlijnen' },
  { value: 'center', label: '▣', title: 'Midden' },
  { value: 'right', label: '◨', title: 'Rechts uitlijnen' },
]
const MOTIONS: { value: OutroMotion; label: string }[] = [
  { value: 'none', label: 'Stilstaand' },
  { value: 'in', label: 'Langzaam inzoomen' },
  { value: 'out', label: 'Langzaam uitzoomen' },
  { value: 'up', label: 'Rustig omhoog' },
]
const HEIGHT = 1920

/**
 * What the end screen fills in from the church's details. Stored the way backend/outro.py
 * reads them, and never shown that way: a line holds a church detail as a block with its
 * current value in it, and nobody types a brace.
 */
const FILLS: { token: string; label: string; value: (c: ChurchInfo) => string; missing: string }[] = [
  { token: '{churchName}', label: 'Naam van de kerk', value: (c) => c.churchName, missing: 'de naam van de kerk' },
  { token: '{serviceTimes}', label: 'Diensttijden', value: (c) => c.serviceTimes.join('  ·  '), missing: 'de diensttijden' },
  { token: '{instagram}', label: 'Instagram', value: (c) => c.instagram, missing: 'het Instagram-account' },
]
const TOKENS = /(\{(?:churchName|serviceTimes|instagram)\})/
const OWN = 'own'
const PLACEHOLDER = 'Nieuwe regel'

/** The text of a line in pieces: text at even places, a church detail at odd ones. */
const piecesOf = (text: string) => text.split(TOKENS)
const fillOf = (token: string) => FILLS.find((f) => f.token === token)!
/** The line as it will read, with every church detail written out. */
const written = (text: string, church: ChurchInfo) =>
  piecesOf(text).map((p, i) => (i % 2 ? fillOf(p).value(church) : p)).join('')

const newLine = (y: number, weight: FontWeight): OutroLine => ({
  text: PLACEHOLDER, y, align: 'center', size: 48, weight, color: '#FFFFFF', font: '', spacing: 0, uppercase: false, delay: 0,
})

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
 * The end screen behind every video. In the order you would think of it: the background,
 * the words on it, the logo, and how it moves. The preview on the left stays put while you
 * work down the list, and a line can be dragged in it to where it should stand.
 */
export default function OutroTab({
  config, church, families, logos, outroUrl, active, onPickLine, onChange, onLogosChanged, onError, onToChurch,
}: Props) {
  const background = config.background
  const setBackground = (patch: Partial<OutroConfig['background']>) => onChange({ background: { ...background, ...patch } })
  const editLine = (index: number, patch: Partial<OutroLine>) =>
    onChange({ lines: config.lines.map((l, i) => (i === index ? { ...l, ...patch } : l)) })

  /** Move every line together, keeping the spacing between them. */
  const moveBlock = (where: 'top' | 'middle' | 'bottom') => {
    if (config.lines.length === 0) return
    const top = Math.min(...config.lines.map((l) => l.y))
    const bottom = Math.max(...config.lines.map((l) => l.y))
    const target = where === 'top' ? 420 : where === 'bottom' ? HEIGHT - 420 - (bottom - top) : (HEIGHT - (bottom - top)) / 2
    const shift = target - top
    onChange({ lines: config.lines.map((l) => ({ ...l, y: Math.round(Math.min(HEIGHT - 40, Math.max(40, l.y + shift))) })) })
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

  return (
    <>
    <p className="tab-intro">
      Dit scherm komt achter elke video. Zet je de naam van de kerk of de diensttijden op een
      regel, dan komen ze uit Gegevens en lopen ze vanzelf mee als je daar iets verandert.
    </p>
    <div className="outro-edit">
      <div className="outro-preview">
        {/* Only the live preview is pinned. The made video is looked at once, so it lives
            with the settings instead of taking up half the column that stays in view. */}
        <div className="stuck">
          <EndScreen config={config} church={church} active={active} onPick={onPickLine} onMove={editLine} />
          <p className="hint">Sleep een regel naar de plek waar je hem wilt hebben.</p>
          <div className="place-row">
            <span className="meta">Alles naar</span>
            <span className="seg small-seg">
              <button onClick={() => moveBlock('top')}>boven</button>
              <button onClick={() => moveBlock('middle')}>midden</button>
              <button onClick={() => moveBlock('bottom')}>onder</button>
            </span>
          </div>
        </div>
      </div>

      <div className="outro-settings">
        <section className="group">
          <h3>Achtergrond</h3>
          <div className="fields">
            <span className="label">Soort</span>
            <div className="seg">
              {BACKGROUNDS.map((b) => (
                <button key={b.value} className={background.type === b.value ? 'on' : ''} onClick={() => setBackground({ type: b.value })}>
                  {b.label}
                </button>
              ))}
            </div>

            {background.type === 'solid' && (
              <>
                <label htmlFor="bgcolor">Kleur</label>
                <input id="bgcolor" type="color" value={background.color} onChange={(e) => setBackground({ color: e.target.value.toUpperCase() })} />
              </>
            )}

            {background.type === 'gradient' && (
              <>
                <span className="label">Kleuren</span>
                <div className="swatches">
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
                    <button className="small" title="Kleur toevoegen" onClick={() => setBackground({ colors: [...background.colors, '#4B1E78'] })}>+ kleur</button>
                  )}
                  {background.colors.length > 2 && (
                    <button className="small" title="Laatste kleur weghalen" onClick={() => setBackground({ colors: background.colors.slice(0, -1) })}>− kleur</button>
                  )}
                </div>
                <label htmlFor="angle">Richting</label>
                <div className="inline">
                  <input id="angle" type="range" min={0} max={360} step={5} value={background.angle} onChange={(e) => setBackground({ angle: Number(e.target.value) })} />
                  <output>{background.angle}°</output>
                </div>
              </>
            )}

            {background.type === 'image' && (
              <>
                <span className="label">Foto</span>
                <label className="upload-link">
                  {background.image ? 'Andere foto kiezen' : 'Foto kiezen'}
                  <input type="file" accept="image/*" onChange={(e) => e.target.files?.[0] && uploadBackground(e.target.files[0])} />
                </label>
                <label htmlFor="darken">Donkerder</label>
                <div className="inline">
                  <input id="darken" type="range" min={0} max={0.8} step={0.05} value={background.darken} onChange={(e) => setBackground({ darken: Number(e.target.value) })} />
                  <output>{Math.round(background.darken * 100)}%</output>
                </div>
                <p className="hint span">Een donkere laag over de foto houdt de tekst leesbaar.</p>
              </>
            )}
          </div>
        </section>

        <section className="group">
          <h3>Teksten</h3>
          <div className="fields">
            <label htmlFor="ofont">Lettertype</label>
            <FontPicker
              id="ofont"
              families={families}
              value={config.font}
              onChange={(font) =>
                onChange({ font, lines: config.lines.map((l) => ({ ...l, weight: l.font ? l.weight : resolveWeight(families, font, l.weight) })) })}
            />
            <p className="hint span">Voor elke regel, tenzij je een regel hieronder een eigen lettertype geeft.</p>
          </div>
          <div className="lines-edit">
            {config.lines.map((line, i) => {
              const weights = weightsOf(families, line.font || config.font)
              return (
                <div key={i} className={`line-edit ${active === i ? 'on' : ''}`} onFocusCapture={() => onPickLine(i)}>
                  <div className="top">
                    <LineText
                      index={i}
                      text={line.text}
                      church={church}
                      onChange={(text) => editLine(i, { text })}
                      onToChurch={onToChurch}
                    />
                    <button className="bare small" onClick={() => onChange({ lines: config.lines.filter((_, n) => n !== i) })} title="Regel weghalen" aria-label="Regel weghalen">✕</button>
                  </div>
                  <div className="bits">
                    <span className="seg small-seg" role="group" aria-label="Uitlijning">
                      {ALIGNMENTS.map((a) => (
                        <button key={a.value} className={line.align === a.value ? 'on' : ''} title={a.title} aria-label={a.title} onClick={() => editLine(i, { align: a.value })}>
                          {a.label}
                        </button>
                      ))}
                    </span>
                    <label>Grootte <input type="number" min={16} max={160} step={2} value={line.size} onChange={(e) => editLine(i, { size: Number(e.target.value) })} /></label>
                    <label>Kleur <input type="color" value={line.color} onChange={(e) => editLine(i, { color: e.target.value.toUpperCase() })} /></label>
                    <label>
                      Dikte
                      <select value={line.weight} disabled={weights.length < 2} onChange={(e) => editLine(i, { weight: e.target.value as FontWeight })}>
                        {weights.map((w) => (
                          <option key={w} value={w}>{WEIGHT_LABELS[w]}</option>
                        ))}
                      </select>
                    </label>
                    <label><input type="checkbox" checked={line.uppercase} onChange={(e) => editLine(i, { uppercase: e.target.checked })} /> Hoofdletters</label>
                  </div>
                  <div className="bits">
                    <span className="font-bit">
                      <FontPicker
                        families={families}
                        label={`Lettertype van regel ${i + 1}`}
                        value={line.font}
                        inherit={{ label: 'Zelfde als de rest', font: config.font }}
                        onChange={(font) => editLine(i, { font, weight: resolveWeight(families, font || config.font, line.weight) })}
                      />
                    </span>
                    <label title="Ruimte tussen de letters">Letterafstand <input type="number" min={0} max={30} step={1} value={line.spacing} onChange={(e) => editLine(i, { spacing: Number(e.target.value) })} /></label>
                    <label title="Of sleep de regel in het voorbeeld">Hoogte <input type="number" min={40} max={1880} step={10} value={line.y} onChange={(e) => editLine(i, { y: Number(e.target.value) })} /></label>
                  </div>
                </div>
              )
            })}
          </div>
          <p style={{ marginTop: '0.6rem' }}>
            <button
              className="small"
              onClick={() => {
                const last = config.lines[config.lines.length - 1]
                onChange({ lines: [...config.lines, newLine(Math.min(1840, (last?.y ?? 900) + 140), resolveWeight(families, config.font, 'bold'))] })
                onPickLine(config.lines.length)
              }}
            >
              + Regel toevoegen
            </button>
          </p>
        </section>

        <section className="group">
          <h3>Logo</h3>
          <p className="hint">Een png zonder achtergrond staat het mooist. Het komt op met de tekst en verdwijnt er weer mee.</p>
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
              + Logo toevoegen
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                onChange={(e) => e.target.files?.[0] && uploadLogo(e.target.files[0])}
              />
            </label>
          </div>
          {config.logo.file && (
            <div className="fields">
              <label htmlFor="logow">Grootte</label>
              <div className="inline">
                <input id="logow" type="range" min={120} max={900} step={20} value={config.logo.width} onChange={(e) => onChange({ logo: { ...config.logo, width: Number(e.target.value) } })} />
              </div>
              <label htmlFor="logoy">Plek</label>
              <div className="inline">
                <span className="meta">boven</span>
                <input id="logoy" type="range" min={80} max={1840} step={20} value={config.logo.y} onChange={(e) => onChange({ logo: { ...config.logo, y: Number(e.target.value) } })} />
                <span className="meta">onder</span>
              </div>
            </div>
          )}
        </section>

        <section className="group">
          <h3>Beweging en duur</h3>
          <div className="fields">
            <label htmlFor="dur">Duur</label>
            <div className="inline">
              <input id="dur" type="range" min={2} max={12} step={0.5} value={config.duration} onChange={(e) => onChange({ duration: Number(e.target.value) })} />
              <output>{String(config.duration).replace('.', ',')} s</output>
            </div>

            <label htmlFor="motion">Achtergrond</label>
            <select id="motion" value={config.motion} onChange={(e) => onChange({ motion: e.target.value as OutroMotion })}>
              {MOTIONS.map((m) => (
                <option key={m.value} value={m.value}>{m.label}</option>
              ))}
            </select>
            <p className="hint span">Een trage beweging houdt het eindscherm levend. Tekst en logo blijven staan.</p>
          </div>
        </section>

        <section className="group">
          <h3>Zoals hij nu in de video staat</h3>
          <div className="made">
            <video src={outroUrl} muted playsInline controls preload="auto"
                   onLoadedMetadata={(e) => (e.currentTarget.currentTime = e.currentTarget.duration / 2)} />
            <div>
              <p className="hint">Wordt opnieuw gemaakt zodra je opslaat, en komt achter elke clip die je daarna maakt.</p>
              <div className="hint own-film">
                <Explain label="Eigen filmpje gebruiken?">
                  Zet het als outro.mp4 in de map templates en zet generate op false in
                  templates/outro.json. Wie de app beheert weet waar die map staat.
                </Explain>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
    </>
  )
}

/**
 * What a line says. Either text of its own, or a church detail with words around it if you
 * want them: "Elke zondag" in front of the service times. The detail itself is a block with
 * today's value in it, filled in again whenever the details change.
 */
function LineText({ index, text, church, onChange, onToChurch }: {
  index: number
  text: string
  church: ChurchInfo
  onChange: (text: string) => void
  onToChurch: () => void
}) {
  const pieces = piecesOf(text)
  const tokens = pieces.filter((_, i) => i % 2 === 1)
  // A line with two details was written by hand in outro.json. It keeps working; the
  // choice above it just cannot name it.
  const kind = tokens.length === 0 ? OWN : tokens.length === 1 ? tokens[0] : 'many'
  const empty = tokens.map(fillOf).filter((f) => !f.value(church).trim())

  const choose = (next: string) => {
    if (next === OWN) {
      // What it said a moment ago, as plain text to go on from.
      onChange(written(text, church).trim() || PLACEHOLDER)
    } else if (tokens.length === 0) {
      const own = text.trim()
      onChange(own && own !== PLACEHOLDER ? `${own} ${next}` : next)
    } else {
      onChange(pieces.map((p, i) => (i === 1 ? next : p)).join(''))
    }
  }
  const editPiece = (at: number, value: string) => onChange(pieces.map((p, i) => (i === at ? value : p)).join(''))
  // "Volg ons op" and the account would run into one word. The space is put in when you
  // leave the field, not while you type, where it would jump in under the cursor.
  const spaceOut = (at: number) => {
    const p = pieces[at]
    if (at === 0 && /[\p{L}\p{N}.,:;!?]$/u.test(p)) editPiece(at, `${p} `)
    if (at > 0 && /^[\p{L}\p{N}]/u.test(p)) editPiece(at, ` ${p}`)
  }

  return (
    <div className="line-text">
      <select aria-label={`Wat er op regel ${index + 1} staat`} value={kind} onChange={(e) => choose(e.target.value)}>
        <option value={OWN}>Eigen tekst</option>
        {FILLS.map((f) => (
          <option key={f.token} value={f.token}>{f.label}</option>
        ))}
        {kind === 'many' && <option value="many" disabled>Meer gegevens</option>}
      </select>
      {kind === OWN ? (
        <input
          id={`oline-${index}`}
          className="own"
          aria-label={`Tekst van regel ${index + 1}`}
          value={text}
          placeholder="Tekst van deze regel"
          onChange={(e) => onChange(e.target.value)}
          onFocus={(e) => e.target.value === PLACEHOLDER && e.target.select()}
        />
      ) : (
        <span className="around">
          {pieces.map((p, i) => i % 2 ? (
            <span key={i} className="fill-chip" title={`Uit Gegevens: ${fillOf(p).label.toLowerCase()}`}>
              {fillOf(p).value(church).trim() || <em>nog leeg</em>}
            </span>
          ) : (
            <input
              key={i}
              id={i === 0 ? `oline-${index}` : undefined}
              className={i === 0 ? 'before' : 'after'}
              aria-label={i === 0 ? `Tekst ervoor op regel ${index + 1}` : `Tekst erna op regel ${index + 1}`}
              value={p}
              placeholder={i === 0 ? 'tekst ervoor' : 'erna'}
              onChange={(e) => editPiece(i, e.target.value)}
              onBlur={() => spaceOut(i)}
            />
          ))}
        </span>
      )}
      {empty.length > 0 && (
        <p className="hint fill-empty">
          Nog leeg: {empty.map((f) => f.missing).join(' en ')}.{' '}
          <button className="link" onClick={onToChurch}>Vul in bij Gegevens</button>
        </p>
      )}
    </div>
  )
}
