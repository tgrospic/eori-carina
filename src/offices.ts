import { parseOib } from './oib'
import type { FormData } from './form'

/** Customs offices that take EORI requests, from carina.gov.hr/e-carina/eori/2486. */
export const OFFICES: [name: string, email: string][] = [
  ['Dubrovnik', 'eori.du@carina.hr'], ['Gospić', 'eori.go@carina.hr'], ['Karlovac', 'eori.ka@carina.hr'],
  ['Koprivnica', 'eori.kc@carina.hr'], ['Krapina', 'eori.kr@carina.hr'], ['Osijek', 'eori.os@carina.hr'],
  ['Ploče', 'eori.pl@carina.hr'], ['Pula', 'eori.pu@carina.hr'], ['Rijeka', 'eori.ri@carina.hr'],
  ['Sisak', 'eori.sk@carina.hr'], ['Slavonski Brod', 'eori.sb@carina.hr'], ['Split', 'eori.st@carina.hr'],
  ['Šibenik', 'eori.si@carina.hr'], ['Varaždin', 'eori.vz@carina.hr'], ['Virovitica', 'eori.vt@carina.hr'],
  ['Vukovar', 'eori.vu@carina.hr'], ['Zadar', 'eori.zd@carina.hr'], ['Zagreb', 'eori.zg1@carina.hr'],
]

/** The file name of the filled form, also named in the email. */
export const pdfName = (data: FormData) => `EORI-zahtjev-${parseOib(data.oib)}.pdf`

/** A mailto: link with the office, subject and body filled in; the PDF is attached by hand. */
export function mailLink(data: FormData): string {
  const oib = parseOib(data.oib)
  const address = [data.street, [data.zip, data.city].filter(Boolean).join(' ')].filter(Boolean).join(', ')
  const body = [
    'Poštovani,',
    '',
    `u privitku dostavljam zahtjev za dodjeljivanje EORI broja za tvrtku ${data.company}, OIB ${oib}, sa sjedištem na adresi ${address}.`,
    '',
    ...(data.phone ? [`Za dodatne informacije dostupan sam na ${data.phone}.`, ''] : []),
    'S poštovanjem,',
    '',
    data.contact,
    data.company,
  ].join('\r\n')
  const subject = `Zahtjev za dodjeljivanje EORI broja – ${data.company}, OIB ${oib}`
  return `mailto:${data.office}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}

/** Lowercase letters and single spaces, without diacritics: "Šibenik " → "sibenik". */
const plain = (t: string) =>
  t.toLowerCase().replace(/đ/g, 'd').normalize('NFD').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim()

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return row[b.length]
}

/**
 * The office in the company's city, allowing a typo or missing diacritics ("Sibenik", "Zagreb-Sesvete"); null when
 * no office has (almost) the city's name, since then the user knows best which office covers the seat.
 */
export function officeFor(city: string): string | null {
  const c = plain(city)
  if (!c) return null
  const hit = OFFICES.find(([name]) => {
    const n = plain(name)
    return c === n || c.startsWith(n + ' ') || distance(c, n) <= (n.length > 6 ? 2 : 1)
  })
  return hit ? hit[1] : null
}
