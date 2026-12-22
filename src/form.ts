export type Consent = '' | 'yes' | 'no'

export interface FormData {
  oib: string
  company: string
  shortName: string
  street: string
  zip: string
  city: string
  contact: string
  phone: string
  email: string
  /** EORI address of the customs office the request goes to; not printed on the form. */
  office: string
  place: string
  date: string
  consent: Consent
  vatCountry1: string
  vatId1: string
  vatCountry2: string
  vatId2: string
  customsCountry1: string
  customsId1: string
  customsCountry2: string
  customsId2: string
}

/** Today as Croatians write it: 21.12.2026. */
export function today(): string {
  return formatDate(new Date())
}

export function formatDate(d: Date): string {
  return `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}.`
}

/**
 * Reads a date written the Croatian way (21.12.2026., 21. 12. 2026, 21/12/2026) or as 2026-12-21; null unless it
 * is a real calendar date.
 */
export function parseDate(text: string): Date | null {
  const t = text.trim()
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t)
  const hr = /^(\d{1,2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{4})\.?$/.exec(t)
  const [y, m, d] = iso ? [+iso[1], +iso[2], +iso[3]] : hr ? [+hr[3], +hr[2], +hr[1]] : [0, 0, 0]
  const date = new Date(y, m - 1, d)
  return y && date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? date : null
}

export function emptyForm(): FormData {
  return {
    oib: '', company: '', shortName: '', street: '', zip: '', city: '',
    contact: '', phone: '', email: '', office: '', place: '', date: today(), consent: '',
    vatCountry1: '', vatId1: '', vatCountry2: '', vatId2: '',
    customsCountry1: '', customsId1: '', customsCountry2: '', customsId2: '',
  }
}

export const extraPairs = [
  ['vatCountry1', 'vatId1'], ['vatCountry2', 'vatId2'],
  ['customsCountry1', 'customsId1'], ['customsCountry2', 'customsId2'],
] as const
