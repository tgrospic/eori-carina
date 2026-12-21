import { readFileSync } from 'node:fs'
import { PDFDocument } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { fillPdf, FillError } from '../fill'
import { emptyForm } from '../form'

const load = (p: string) => {
  const b = readFileSync(new URL(`../../public/${p}`, import.meta.url))
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
}
const data = {
  ...emptyForm(), oib: 'HR 694 351 515 30', company: 'Primjer d.o.o.', street: 'Ilica 1', zip: '10000',
  city: 'Zagreb', contact: 'Ana Anić', phone: '+385 1 234 5678', email: 'ana@primjer.hr', consent: 'yes' as const,
}

describe('fillPdf', () => {
  it('fills the official form', async () => {
    const bytes = await fillPdf(load('obrazac.pdf'), load('font.ttf'), data)
    const doc = await PDFDocument.load(bytes)
    expect(doc.getPageCount()).toBe(1)
    expect(doc.getTitle()).toBe('Zahtjev za dodjeljivanje EORI broja')
  })
  it('rejects a missing field', async () => {
    await expect(fillPdf(load('obrazac.pdf'), load('font.ttf'), { ...data, city: '' })).rejects.toThrow(FillError)
  })
})
