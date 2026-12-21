import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parsePage } from '../sudreg'

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}.html`, import.meta.url), 'utf8')

describe('parsePage', () => {
  it('reads name, short name and seat', () => {
    expect(parsePage(fixture('found'))).toEqual({
      company: 'Hrvatski Telekom d.d.', shortName: 'HT d.d.', street: 'Radnička cesta 21', city: 'Zagreb',
    })
  })
  it('returns null for an unknown OIB', () => expect(parsePage(fixture('missing'))).toBeNull())
})
