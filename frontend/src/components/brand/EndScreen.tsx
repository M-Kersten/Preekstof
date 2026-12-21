import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { api, type ChurchInfo, type OutroConfig, type OutroLine } from '../../api'
import { cssWeight } from '../../subtitleLayout'
import { FREE_TEXT, TAGS, TAG_TYPE } from './tags'

const MARGIN = 60
const HEIGHT = 1920
const TOKENS = /(\{(?:churchName|serviceTimes|instagram)\})/
const tagOf = (token: string) => TAGS.find((t) => t.token === token)

/** Where the editing caret starts: at a place in the stored text, or around all of it. */
export interface Editing {
  index: number
  offset?: number
}

interface Props {
  config: OutroConfig
  church: ChurchInfo | null
  active: number | null
  editing: Editing | null
  onPick: (index: number | null) => void
  onEditing: (editing: Editing | null) => void
  onMove: (index: number, patch: Partial<OutroLine>) => void
  onText: (index: number, text: string) => void
  /** A tag or new words put on an empty part of the screen, at this height. */
  onDropNew: (what: string, y: number) => void
  /** The logo dragged up or down. */
  onLogoMove: (y: number) => void
}

/** Put a line's text into its element: words as text, the church's details as tags. */
function draw(el: HTMLElement, text: string, church: ChurchInfo | null) {
  el.replaceChildren(...text.split(TOKENS).filter(Boolean).map((piece) => {
    const tag = tagOf(piece)
    if (!tag) return document.createTextNode(piece)
    return tagNode(tag, church)
  }))
}

function tagNode(tag: (typeof TAGS)[number], church: ChurchInfo | null): HTMLElement {
  const span = document.createElement('span')
  const value = tag.value(church).trim()
  span.className = value ? 'tag' : 'tag empty'
  span.contentEditable = 'false'
  span.dataset.token = tag.token
  // Empty in the video; here it says what belongs there, or the line would vanish.
  span.textContent = value || tag.label
  return span
}

/** Read a line back out of its element: the words, with a token for each tag. */
function read(node: Node): string {
  let out = ''
  node.childNodes.forEach((n) => {
    if (n.nodeType === Node.TEXT_NODE) out += n.textContent ?? ''
    else if (n instanceof HTMLElement) out += n.dataset.token ?? (n.tagName === 'BR' ? ' ' : read(n))
  })
  return out
}
const tidy = (text: string) => text.replace(/[\u00a0\u200b\n]/g, ' ').replace(/ {2,}/g, ' ').trim()

/** The text position under a point on the screen, whichever way this browser offers it. */
function caretAt(x: number, y: number): { node: Node; offset: number } | null {
  const d = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null
  }
  if (d.caretPositionFromPoint) {
    const p = d.caretPositionFromPoint(x, y)
    return p ? { node: p.offsetNode, offset: p.offset } : null
  }
  const r = document.caretRangeFromPoint?.(x, y)
  return r ? { node: r.startContainer, offset: r.startOffset } : null
}

/** How far into a line's stored text a caret position is. A tag counts as its token. */
function offsetIn(el: HTMLElement, at: { node: Node; offset: number }): number | null {
  let count = 0
  const nodes = Array.from(el.childNodes)
  if (at.node === el) {
    return nodes.slice(0, at.offset).reduce((n, c) => n + (c instanceof HTMLElement ? c.dataset.token ?? '' : c.textContent ?? '').length, 0)
  }
  for (const n of nodes) {
    if (n instanceof HTMLElement && n.dataset.token) {
      if (n.contains(at.node)) return count + n.dataset.token.length
      count += n.dataset.token.length
    } else {
      if (n === at.node) return count + at.offset
      count += n.textContent?.length ?? 0
    }
  }
  return null
}

/** Put a range at a place in a line's stored text, the reverse of offsetIn. */
function placeAt(el: HTMLElement, offset: number, range: Range): boolean {
  let count = 0
  for (const n of Array.from(el.childNodes)) {
    const size = n instanceof HTMLElement ? (n.dataset.token ?? '').length : n.textContent?.length ?? 0
    if (offset <= count + size) {
      if (n instanceof HTMLElement) {
        if (offset === count) range.setStartBefore(n)
        else range.setStartAfter(n)
      } else {
        range.setStart(n, offset - count)
      }
      range.collapse(true)
      return true
    }
    count += size
  }
  return false
}

/** A token put into text, with a space either side where words would otherwise touch. */
function insertAt(text: string, at: number, token: string): string {
  const before = text.slice(0, at)
  const after = text.slice(at)
  const left = before && !/\s$/.test(before) ? ' ' : ''
  const right = after && !/^[\s.,:;!?)]/.test(after) ? ' ' : ''
  return before + left + token + right + after
}

/**
 * The end screen, edited where it stands. Click a text to type in it, drag it to move it up
 * or down or to a side, drop a tag from beside it onto the screen or into a text, and double
 * click an empty spot for new words.
 *
 * Only the background moves, the way backend/outro.py moves it: the text and the logo stay
 * where they are put, here and in the made video.
 */
export default function EndScreen({ config, church, active, editing, onPick, onEditing, onMove, onText, onDropNew, onLogoMove }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(300 / 1080)
  const [dropping, setDropping] = useState(false)
  const drag = useRef<{ index: number; x: number; y: number; startY: number; moved: boolean; offset: number | null } | null>(null)
  const logoDrag = useRef<{ y: number; startY: number } | null>(null)

  useEffect(() => {
    const el = box.current
    if (!el) return
    const observer = new ResizeObserver(() => setScale(el.clientWidth / 1080))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const bg = config.background
  const style: React.CSSProperties =
    bg.type === 'gradient'
      ? { backgroundImage: `linear-gradient(${bg.angle + 90}deg, ${bg.colors.join(', ')})` }
      : bg.type === 'image'
        ? { backgroundImage: `url(/templates/${bg.image})`, backgroundSize: 'cover', backgroundPosition: 'center' }
        : { background: bg.color }

  const heightAt = (clientY: number) => {
    const top = box.current?.getBoundingClientRect().top ?? 0
    return Math.round(Math.min(HEIGHT - 40, Math.max(40, (clientY - top) / scale)) / 5) * 5
  }

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>, index: number) => {
    if (editing?.index === index) return // typing: the pointer selects words
    // Where in the words the click is, read now: picking a line brings up the toolbar, and
    // by the time the button comes up again the screen may have moved under the pointer.
    const at = caretAt(e.clientX, e.clientY)
    const offset = at && e.currentTarget.contains(at.node) ? offsetIn(e.currentTarget, at) : null
    drag.current = { index, x: e.clientX, y: e.clientY, startY: config.lines[index].y, moved: false, offset }
    onPick(index)
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    const el = box.current
    if (!d || !el) return
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return
    d.moved = true
    const y = Math.round(Math.min(HEIGHT - 40, Math.max(40, d.startY + (e.clientY - d.y) / scale)) / 5) * 5
    // Sideways: the third of the frame the pointer is in decides the alignment.
    const x = (e.clientX - el.getBoundingClientRect().left) / el.clientWidth
    const align: OutroLine['align'] = x < 0.28 ? 'left' : x > 0.72 ? 'right' : 'center'
    onMove(d.index, { y, align })
  }
  const onPointerUp = () => {
    const d = drag.current
    drag.current = null
    // A click that did not move is a click to type, right where it landed.
    if (d && !d.moved) onEditing({ index: d.index, offset: d.offset ?? undefined })
  }

  const onDrop = (e: React.DragEvent) => {
    const what = e.dataTransfer.getData(TAG_TYPE)
    setDropping(false)
    if (!what) return
    e.preventDefault() // or the browser types the tag's text into the line itself
    const lineEl = (e.target as HTMLElement).closest<HTMLElement>('.line')
    const index = lineEl ? Number(lineEl.dataset.index) : -1
    const tag = tagOf(what)
    if (!lineEl || !tag) {
      onDropNew(what, heightAt(e.clientY))
      return
    }
    const at = caretAt(e.clientX, e.clientY)
    if (editing?.index === index) {
      // Being typed in: the tag goes in under the pointer and the typing carries on.
      const range = document.createRange()
      if (at && lineEl.contains(at.node)) {
        range.setStart(at.node, at.offset)
        range.collapse(true)
      } else {
        range.selectNodeContents(lineEl)
        range.collapse(false)
      }
      const node = tagNode(tag, church)
      range.insertNode(node)
      // A space either side where words would otherwise touch the tag.
      const prev = node.previousSibling
      if (prev && !/\s$/.test(prev.textContent ?? '')) node.before(' ')
      const next = node.nextSibling
      if (next && !/^[\s.,:;!?)]/.test(next.textContent ?? '')) node.after(' ')
      range.setStartAfter(node.nextSibling && node.nextSibling.textContent === ' ' ? node.nextSibling : node)
      range.collapse(true)
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range)
      return
    }
    const text = config.lines[index].text
    const offset = at && lineEl.contains(at.node) ? offsetIn(lineEl, at) : null
    onText(index, insertAt(text, offset ?? text.length, what))
    onPick(index)
  }

  return (
    <div
      className={`endscreen editable ${dropping ? 'dropping' : ''}`}
      ref={box}
      onPointerDown={(e) => e.target === e.currentTarget || (e.target as HTMLElement).classList.contains('endscreen-bg') ? onPick(null) : undefined}
      onDoubleClick={(e) => !(e.target as HTMLElement).closest('.line') && onDropNew(FREE_TEXT, heightAt(e.clientY))}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(TAG_TYPE)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
        setDropping(true)
      }}
      onDragLeave={(e) => !box.current?.contains(e.relatedTarget as Node) && setDropping(false)}
      onDrop={onDrop}
    >
      <div
        className={`endscreen-bg ${config.motion !== 'none' ? `moving-${config.motion}` : ''}`}
        style={{ ...style, animationDuration: `${config.duration}s` }}
      />
      {bg.type === 'image' && bg.darken > 0 && <div className="veil" style={{ background: `rgba(0,0,0,${bg.darken})` }} />}
      {config.logo.file && (
        <img
          className="outro-logo"
          alt="Logo, sleep om te verplaatsen"
          draggable={false}
          src={api.logoUrl(config.logo.file)}
          style={{ width: config.logo.width * scale, left: '50%', top: config.logo.y * scale, transform: 'translate(-50%, -50%)' }}
          onPointerDown={(e) => {
            logoDrag.current = { y: e.clientY, startY: config.logo.y }
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={(e) => {
            const d = logoDrag.current
            if (d) onLogoMove(Math.round(Math.min(HEIGHT - 80, Math.max(80, d.startY + (e.clientY - d.y) / scale)) / 10) * 10)
          }}
          onPointerUp={() => (logoDrag.current = null)}
          onPointerCancel={() => (logoDrag.current = null)}
        />
      )}
      {config.lines.map((line, i) => (
        <Line
          key={i}
          index={i}
          line={line}
          font={line.font || config.font}
          scale={scale}
          church={church}
          on={active === i}
          editing={editing?.index === i ? editing : null}
          onPointerDown={(e) => onPointerDown(e, i)}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPick={() => onPick(i)}
          onEditing={onEditing}
          onMove={(patch) => onMove(i, patch)}
          onText={(text) => onText(i, text)}
        />
      ))}
    </div>
  )
}

function Line({ index, line, font, scale, church, on, editing, onPointerDown, onPointerMove, onPointerUp, onPick, onEditing, onMove, onText }: {
  index: number
  line: OutroLine
  font: string
  scale: number
  church: ChurchInfo | null
  on: boolean
  editing: Editing | null
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void
  onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => void
  onPointerUp: () => void
  onPick: () => void
  onEditing: (editing: Editing | null) => void
  onMove: (patch: Partial<OutroLine>) => void
  onText: (text: string) => void
}) {
  const el = useRef<HTMLDivElement>(null)
  const typing = editing !== null
  const values = TAGS.map((t) => t.value(church)).join('|')

  // The words are drawn by hand rather than by React: while somebody types, the element is
  // theirs, and a render putting its own idea of the text back would move the caret.
  useLayoutEffect(() => {
    // A line made to be typed in straight away still needs its words drawn first.
    if (el.current && (!typing || el.current.childNodes.length === 0)) draw(el.current, line.text, church)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [line.text, values, typing])

  // Start typing: the caret where the click was, or all of it selected for new words.
  useLayoutEffect(() => {
    const node = el.current
    if (!editing || !node) return
    node.focus()
    const range = document.createRange()
    if (editing.offset === undefined || !placeAt(node, editing.offset, range)) range.selectNodeContents(node)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
  }, [editing])

  const done = () => {
    if (!el.current) return
    const text = tidy(read(el.current))
    onEditing(null)
    if (text !== line.text) onText(text)
    else draw(el.current, line.text, church)
  }

  const place: React.CSSProperties =
    line.align === 'left'
      ? { left: MARGIN * scale, right: 'auto', textAlign: 'left', maxWidth: `calc(100% - ${MARGIN * 2 * scale}px)` }
      : line.align === 'right'
        ? { right: MARGIN * scale, left: 'auto', textAlign: 'right', maxWidth: `calc(100% - ${MARGIN * 2 * scale}px)` }
        : { left: '50%', width: 'max-content', textAlign: 'center', maxWidth: `calc(100% - ${MARGIN * 2 * scale}px)` }

  return (
    <div
      ref={el}
      data-index={index}
      className={`line ${on ? 'on' : ''} ${typing ? 'typing' : ''}`}
      role="textbox"
      aria-label={`Tekst ${index + 1} op het eindscherm`}
      tabIndex={0}
      contentEditable={typing}
      suppressContentEditableWarning
      spellCheck={false}
      style={{
        ...place,
        top: line.y * scale,
        transform: line.align === 'center' ? 'translate(-50%, -50%)' : 'translateY(-50%)',
        // A big name over two lines covers the small words above it. Smaller text lies on
        // top, so every line can still be clicked; the one picked lies on top of all.
        zIndex: on || typing ? 400 : 300 - line.size,
        fontFamily: `'${font}', sans-serif`,
        fontWeight: cssWeight(line.weight),
        fontSize: line.size * scale,
        letterSpacing: line.spacing * scale,
        textTransform: line.uppercase ? 'uppercase' : 'none',
        color: line.color,
      }}
      onFocus={onPick}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onBlur={() => typing && done()}
      onPaste={(e) => {
        // Words only: formatting from a web page has no place in a line of the video.
        e.preventDefault()
        const words = e.clipboardData.getData('text/plain').replace(/\s+/g, ' ')
        const range = window.getSelection()?.getRangeAt(0)
        if (!range) return
        range.deleteContents()
        const node = document.createTextNode(words)
        range.insertNode(node)
        range.setStartAfter(node)
      }}
      onKeyDown={(e) => {
        if (typing) {
          if (e.key === 'Enter' || e.key === 'Escape') {
            e.preventDefault() // Escape would otherwise close the whole window
            el.current?.blur()
          }
          return
        }
        if (e.key === 'Enter') {
          e.preventDefault()
          onEditing({ index })
        }
        if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault()
          onText('') // an empty line is taken away
        }
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault()
          onMove({ y: Math.min(HEIGHT - 40, Math.max(40, line.y + (e.key === 'ArrowUp' ? -10 : 10))) })
        }
      }}
    />
  )
}
