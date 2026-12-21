const EVENT = 'health-changed'

/** Something the readiness check looks at changed: it asks again, instead of within the minute. */
export const announceHealthChange = () => window.dispatchEvent(new Event(EVENT))

export function onHealthChange(then: () => void): () => void {
  window.addEventListener(EVENT, then)
  return () => window.removeEventListener(EVENT, then)
}
