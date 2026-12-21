/** Where a church without an account of its own asks for a key from the shared pot. */
export const CONTACT = 'info@merijnkersten.nl'

/** A mail asking for a key, with what is needed to make one already in it. */
export function keyRequest(version: string): string {
  const subject = 'Sleutel voor Preekstof aanvragen'
  const body = [
    'Hallo Merijn,',
    '',
    'Wij willen Preekstof gebruiken en vragen een sleutel voor Claude aan.',
    '',
    'Naam van de kerk:',
    'Plaats:',
    'Mijn naam:',
    'Hoeveel diensten per maand, ongeveer:',
    '',
    'Groet,',
    '',
    `Verstuurd vanuit Preekstof ${version}`,
  ].join('\n')
  return `mailto:${CONTACT}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}
