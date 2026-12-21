import type { FormData } from './form'

// Court register (Sudski registar) public company page. It allows cross-origin reads, so the browser asks it directly.
const PAGE = 'https://sudreg.pravosudje.hr/ords/r/esudreg/public/podaci-o-poslovnom-subjektu?p28_oib='

export type Company = Pick<FormData, 'company' | 'shortName' | 'street' | 'city'>

const entities: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
const decode = (s: string) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&([a-z]+);/gi, (m, n) => entities[n] ?? m)

const all = (s: string, re: RegExp) => [...s.matchAll(re)].map(m => m[1])

/** Tables of one register section, each as rows of cells, each cell as lines of text. */
function section(html: string, id: number): string[][][][] {
  const start = html.indexOf(`<div id="div_kat_${id}">`)
  if (start < 0) return []
  const end = html.indexOf('<div id="div_kat_', start + 1)
  const body = html.slice(start, end < 0 ? undefined : end)
  return all(body, /<table[^>]*>([\s\S]*?)<\/table>/g).map(t =>
    all(t, /<tr[^>]*>([\s\S]*?)<\/tr>/g).map(r =>
      all(r, /<td[^>]*>([\s\S]*?)<\/td>/g).map(c =>
        c.split(/<br\s*\/?>/i).map(l => decode(l.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim()).filter(Boolean))))
}

/** Maps the public company page to form fields; null when the OIB is not registered. */
export function parsePage(html: string): Company | null {
  if (!/id="P28_MBS_OIB_VALIDAN"[^>]*value="1"/.test(html)) return null
  // Tvrtka: full name, then names in other languages (two cells), then the short name.
  const names = section(html, 100000).map(t => t[0] ?? []).filter(row => row.length === 1).map(row => row[0][0])
  // Sjedište/adresa: "Zagreb (Grad Zagreb)", then the street lines. The register has no postal code.
  const [place = '', ...street] = section(html, 600000)[0]?.[0]?.[0] ?? []
  return {
    company: names[0] ?? '',
    shortName: names[1] ?? '',
    street: street.join(', '),
    city: place.replace(/\s*\(.*\)\s*$/, ''),
  }
}

export async function lookupCompany(oib: string, signal?: AbortSignal): Promise<Company | null> {
  const res = await fetch(PAGE + oib, { signal })
  if (!res.ok) throw new Error(`register ${res.status}`)
  return parsePage(await res.text())
}
