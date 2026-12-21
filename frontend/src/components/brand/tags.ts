import type { ChurchInfo } from '../../api'

/** What a tag carries while it is dragged from the tray onto the end screen. */
export const TAG_TYPE = 'application/x-preekstof-tag'
/** Dragged instead of a tag: a new line of the user's own words. */
export const FREE_TEXT = 'text'

/**
 * The church's details that can stand on the end screen. Stored as a token the way
 * backend/outro.py fills them in; on screen a tag with today's value in it.
 */
export const TAGS = [
  { token: '{churchName}', label: 'Naam van de kerk', value: (c: ChurchInfo | null) => c?.churchName ?? '', size: 84 },
  { token: '{serviceTimes}', label: 'Diensttijden', value: (c: ChurchInfo | null) => (c?.serviceTimes ?? []).join('  ·  '), size: 46 },
  { token: '{instagram}', label: 'Instagram', value: (c: ChurchInfo | null) => c?.instagram ?? '', size: 52 },
]
