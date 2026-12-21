import fontkit from '@pdf-lib/fontkit'
import { PDFDocument, rgb } from 'pdf-lib'
import { parseDate, type FormData } from './form'
import { parseOib, validOib } from './oib'

import { FillError } from './errors'

export { FillError }

/** Writes the data onto page one of the official Carinska uprava EORI form. */
export async function fillPdf(template: ArrayBuffer, fontBytes: ArrayBuffer, data: FormData): Promise<Uint8Array> {
  const oib = parseOib(data.oib)
  const date = parseDate(data.date)
  const required = ['company', 'street', 'zip', 'city', 'contact', 'phone', 'email', 'date', 'consent'] as const
  if (required.some(k => !data[k].trim()) || !validOib(oib) || !/^\d{5}$/.test(data.zip) ||
      !/^(yes|no)$/.test(data.consent) || !date) {
    throw new FillError('Provjeri obvezna polja.')
  }
  const doc = await PDFDocument.load(template)
  doc.registerFontkit(fontkit)
  const font = await doc.embedFont(fontBytes, { subset: true })
  const page = doc.getPage(0)
  const sx = page.getWidth() / 703, sy = page.getHeight() / 994
  const ink = rgb(0.06, 0.19, 0.27)

  const field = (value: string, x: number, y: number, w: number, max = 9, min = 5) => {
    const v = (value || '').trim()
    if (!v) return
    const size = Math.min(max, (w * sx) / font.widthOfTextAtSize(v, 1))
    if (size < min) throw new FillError(`Unos „${v.slice(0, 30)}…” predug je za službeni obrazac. Skrati ga.`)
    page.drawText(v, { x: x * sx, y: page.getHeight() - y * sy, font, size, color: ink })
  }
  const circle = (left: number, right: number, y: number, h: number) =>
    page.drawEllipse({
      x: ((left + right) / 2) * sx, y: page.getHeight() - y * sy,
      xScale: ((right - left) / 2) * sx, yScale: h * sy, borderColor: ink, borderWidth: 1,
    })

  field(data.company, 225, 134, 430)
  field(data.shortName, 225, 172, 430)
  field(data.street, 35, 272, 280)
  field(data.city, 330, 272, 325)
  field(data.zip, 35, 312, 280)
  field('Hrvatska', 330, 312, 325)
  ;[...oib].forEach((d, i) => field(d, 233 + 37.6 * i, 355, 15, 7.5))
  circle(184, 316, 451, 8)
  for (const i of [1, 2] as const) {
    const y = 380 + 13 * i
    field(data[`vatCountry${i}`], 360, y, 133, 6.6)
    field(data[`vatId${i}`], 502, y, 155, 6.6)
    field(data[`customsCountry${i}`], 404, 493 + 12 * i, 89, 6.6)
    field(data[`customsId${i}`], 502, 493 + 12 * i, 155, 6.6)
  }
  field(data.contact, 128, 567, 199, 7.3)
  field(data.phone, 406, 567, 251, 7.3)
  field(data.email, 406, 580, 251, 7.3)
  if (data.consent === 'yes') circle(264, 332, 781, 9)
  else circle(345, 430, 781, 9)
  field(data.place || data.city, 46, 894, 102, 7)
  const pad = (n: number) => String(n).padStart(2, '0')
  field(`${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}.`, 183, 894, 67, 7)
  doc.setTitle('Zahtjev za dodjeljivanje EORI broja')
  return doc.save()
}
