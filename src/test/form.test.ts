import { describe, expect, it } from 'vitest'
import { formatDate, parseDate } from '../form'

describe('parseDate', () => {
  it('reads Croatian and ISO dates', () => {
    for (const t of ['21.12.2026.', '21.12.2026', ' 21. 12. 2026. ', '21/12/2026', '2026-12-21'])
      expect(parseDate(t)?.getTime()).toBe(new Date(2026, 11, 21).getTime())
  })

  it('rejects dates that do not exist', () => {
    for (const t of ['31.2.2026.', '0.1.2026.', '12.2026.', 'danas', ''])
      expect(parseDate(t)).toBeNull()
  })

  it('writes the Croatian way', () => {
    expect(formatDate(new Date(2026, 0, 5))).toBe('5.1.2026.')
  })
})
